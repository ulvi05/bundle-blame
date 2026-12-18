import { relative } from 'node:path';
import type { PackageReport, Report } from '../analyze.js';
import { packageNameFromSpecifier } from '../core/package-name.js';
import { builtinRules, type Rule } from '../rules/index.js';
import { BARREL_MIN_REEXPORTS, type SourceScan } from '../scan/files.js';
import type { ImportSite } from '../scan/imports.js';
import type { Suggestion } from './types.js';

export interface AdviseOptions {
  /** Project root; suggestion paths are relative to it. */
  root: string;
  /** Defaults to the rules shipped with bundle-blame. */
  rules?: readonly Rule[];
}

interface SiteRef extends ImportSite {
  /** Absolute path of the importing file. */
  file: string;
}

function posixRelative(root: string, file: string): string {
  return relative(root, file).replace(/\\/g, '/') || file;
}

function ruleMessage(rule: Rule): string {
  const head =
    rule.kind === 'replace'
      ? `Replace ${rule.package} with ${rule.alternative}.`
      : `Import only what you use from ${rule.package}: ${rule.alternative}.`;
  return rule.note ? `${head} ${rule.note}` : head;
}

/**
 * Adds suggestions to each package of `report`. Each suggestion points at the
 * first source location that causes it, when one is known.
 *
 * Rules apply to the package they name: `replace` rules to every import of it,
 * `narrow-import` rules to root imports and `import * as` (namespace) imports.
 * Packages without a rule get a namespace-import hint when one of their
 * imports is a namespace import. A barrel file adds a hint to every package
 * whose import chain goes through it.
 */
export function advise(report: Report, scans: readonly SourceScan[], options: AdviseOptions): Report {
  const rules = new Map((options.rules ?? builtinRules).map((r) => [r.package, r]));
  const root = options.root;

  const sitesByPackage = new Map<string, SiteRef[]>();
  for (const scan of scans) {
    for (const site of scan.imports) {
      const pkg = packageNameFromSpecifier(site.specifier);
      if (!pkg) continue;
      const list = sitesByPackage.get(pkg) ?? [];
      list.push({ ...site, file: scan.file });
      sitesByPackage.set(pkg, list);
    }
  }
  for (const list of sitesByPackage.values()) {
    list.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
  }

  const barrels = scans.filter((s) => s.reexports >= BARREL_MIN_REEXPORTS);

  const adviseOne = (p: PackageReport): Suggestion[] => {
    const out: Suggestion[] = [];
    const sites = sitesByPackage.get(p.name) ?? [];
    const rule = rules.get(p.name);

    if (rule) {
      const hits = sites.filter(
        (s) => rule.kind === 'replace' || s.specifier === p.name || s.kind === 'namespace',
      );
      const first = hits[0];
      if (first) {
        out.push({
          kind: rule.kind,
          message: ruleMessage(rule),
          savingRatio: rule.savingRatio,
          savingBytes: Math.round(p.size * rule.savingRatio),
          file: posixRelative(root, first.file),
          line: first.line,
        });
      }
    } else {
      const ns = sites.find((s) => s.kind === 'namespace');
      if (ns) {
        out.push({
          kind: 'namespace-import',
          message: `A namespace import (import * as …) loads every export of ${p.name}. Import only the members you use.`,
          file: posixRelative(root, ns.file),
          line: ns.line,
        });
      }
    }

    for (const barrel of barrels) {
      if (!p.chain.includes(barrel.moduleName)) continue;
      out.push({
        kind: 'barrel',
        message: `${barrel.moduleName} re-exports ${barrel.reexports} modules, so importing from it pulls them all in. Import the module directly.`,
        file: posixRelative(root, barrel.file),
        ...(barrel.firstReexportLine !== null ? { line: barrel.firstReexportLine } : {}),
      });
    }
    return out;
  };

  return {
    ...report,
    packages: report.packages.map((p) => ({ ...p, suggestions: adviseOne(p) })),
  };
}
