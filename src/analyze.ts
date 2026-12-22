import type { Suggestion } from './advice/types.js';
import { chainLabels, findChain } from './core/chain.js';
import { indexModules, type BundleGraph, type GraphModule, type SizeKind } from './core/graph.js';
import { packageNameFromPath } from './core/package-name.js';
import { defaultPreset } from './presets/default.js';
import type { Preset } from './presets/types.js';

export interface PackageReport {
  name: string;
  /** Bytes, measured as described by `Report.sizeKind`. */
  size: number;
  /** Bytes in the output files on disk; only when `Report.sizeKind` is `gzip`. */
  outputSize?: number;
  /** Share of the whole bundle, 0..1. */
  share: number;
  moduleCount: number;
  /** Entry the chain starts from (e.g. `/dashboard`); null if unknown or already the first link. */
  chainRoot: string | null;
  /** e.g. ['components/DateCell.tsx', 'moment']. */
  chain: string[];
  /** Entries (pages, for Next.js) whose output includes this package. */
  entries: string[];
  /** Hints from `advise()`; empty until the source files have been scanned. */
  suggestions: Suggestion[];
}

export interface Report {
  bundler: string;
  sizeKind: SizeKind;
  preset: string;
  /** Heading for `PackageReport.entries`, from the preset. */
  entriesTitle: string;
  totalSize: number;
  /** The output files' size on disk; only when `sizeKind` is `gzip`. */
  totalOutputSize?: number;
  /** Why the sizes are the bundler's own and not gzip (set by `runReport`). */
  sizeWarning?: string;
  nodeModulesSize: number;
  packageCount: number;
  packages: PackageReport[];
  /**
   * Size of every package in the bundle, framework packages included, not only the
   * top ones in `packages`: lets `--compare` tell a new package from one ranked lower.
   */
  packageSizes: Record<string, number>;
  /** Framework packages left out of `packages` (see `--all`). */
  hiddenFramework: string[];
}

export interface AnalyzeOptions {
  /** How many packages to report (default 10). */
  top?: number;
  /** Report the preset's framework packages too. */
  includeFramework?: boolean;
  preset?: Preset;
}

/** Preset labels for the entries of `modules`; raw names when none is user-facing. */
function entryLabels(modules: Iterable<GraphModule>, preset: Preset): string[] {
  const labelled = new Set<string>();
  const raw = new Set<string>();
  for (const m of modules) {
    for (const entry of m.entries) {
      const label = preset.entryLabel(entry);
      if (label !== null) labelled.add(label);
      else raw.add(entry);
    }
  }
  return [...(labelled.size > 0 ? labelled : raw)].sort();
}

export function analyze(graph: BundleGraph, options: AnalyzeOptions = {}): Report {
  const top = options.top ?? 10;
  const preset = options.preset ?? defaultPreset;
  const index = indexModules(graph);

  const byPackage = new Map<string, GraphModule[]>();
  let totalSize = 0;
  let totalOutputSize = 0;
  let nodeModulesSize = 0;
  for (const m of graph.modules) {
    if (m.size <= 0) continue;
    totalSize += m.size;
    totalOutputSize += m.outputSize ?? 0;
    const pkg = packageNameFromPath(m.path);
    if (!pkg) continue;
    nodeModulesSize += m.size;
    const list = byPackage.get(pkg) ?? [];
    list.push(m);
    byPackage.set(pkg, list);
  }

  const sized = [...byPackage.entries()]
    .map(([name, modules]) => ({ name, modules, size: modules.reduce((sum, m) => sum + m.size, 0) }))
    .sort((a, b) => b.size - a.size || a.name.localeCompare(b.name));

  const hiddenFramework: string[] = [];
  const visible = sized.filter((p) => {
    if (options.includeFramework || !preset.frameworkPackages.has(p.name)) return true;
    hiddenFramework.push(p.name);
    return false;
  });

  const label = (m: GraphModule): string | null =>
    preset.isTransparent(m) ? null : (packageNameFromPath(m.path) ?? m.name);

  const measured = graph.sizeKind === 'gzip' || graph.sizeKind === 'compressed';
  const packages = visible.slice(0, top).map(({ name, modules, size }): PackageReport => {
    const ids = findChain(index, modules.map((m) => m.id)) ?? [];
    const chain = chainLabels(index, ids, label);
    const root = ids.length > 0 ? index.get(ids[0]!) : undefined;
    let chainRoot = root ? (entryLabels([root], preset)[0] ?? null) : null;
    // When the entry is a module itself (esbuild, Vite), it is already the first link.
    if (chainRoot === chain[0]) chainRoot = null;
    return {
      name,
      size,
      ...(measured ? { outputSize: modules.reduce((sum, m) => sum + (m.outputSize ?? 0), 0) } : {}),
      share: totalSize > 0 ? size / totalSize : 0,
      moduleCount: modules.length,
      chainRoot,
      chain,
      entries: entryLabels(modules, preset),
      suggestions: [],
    };
  });

  return {
    bundler: graph.bundler,
    sizeKind: graph.sizeKind,
    preset: preset.name,
    entriesTitle: preset.entriesTitle,
    totalSize,
    ...(measured ? { totalOutputSize } : {}),
    nodeModulesSize,
    packageCount: byPackage.size,
    packages,
    packageSizes: Object.fromEntries(sized.map((p) => [p.name, p.size])),
    hiddenFramework,
  };
}
