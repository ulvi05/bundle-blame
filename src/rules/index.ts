import { InputError } from '../core/errors.js';
import rulesJson from './rules.json' with { type: 'json' };

/**
 * A known heavy package and a lighter option.
 *
 * - `replace`: the package should be swapped for `alternative` wherever it is imported.
 * - `narrow-import`: the package is fine when only a few members are used, but a root
 *   import or a namespace import (`import * as X`) pulls in the whole library.
 */
export interface Rule {
  package: string;
  kind: 'replace' | 'narrow-import';
  alternative: string;
  /** Share of the package's size that is typically saved, 0..1. Always shown as an estimate. */
  savingRatio: number;
  note?: string;
}

const KINDS = new Set<Rule['kind']>(['replace', 'narrow-import']);

/** Checks the shape of a rule list and returns it typed. Throws `InputError` on bad data. */
export function parseRules(json: unknown): Rule[] {
  if (!Array.isArray(json)) throw new InputError('Rules must be a JSON array.');
  const seen = new Set<string>();
  return json.map((raw, i): Rule => {
    const where = `rule #${i + 1}`;
    if (typeof raw !== 'object' || raw === null) throw new InputError(`${where} is not an object.`);
    const r = raw as Record<string, unknown>;
    if (typeof r.package !== 'string' || r.package === '') {
      throw new InputError(`${where}: "package" must be a non-empty string.`);
    }
    if (seen.has(r.package)) throw new InputError(`${where}: duplicate rule for "${r.package}".`);
    seen.add(r.package);
    if (!KINDS.has(r.kind as Rule['kind'])) {
      throw new InputError(`${where} (${r.package}): "kind" must be "replace" or "narrow-import".`);
    }
    if (typeof r.alternative !== 'string' || r.alternative === '') {
      throw new InputError(`${where} (${r.package}): "alternative" must be a non-empty string.`);
    }
    if (typeof r.savingRatio !== 'number' || r.savingRatio <= 0 || r.savingRatio > 1) {
      throw new InputError(`${where} (${r.package}): "savingRatio" must be a number in (0, 1].`);
    }
    if (r.note !== undefined && typeof r.note !== 'string') {
      throw new InputError(`${where} (${r.package}): "note" must be a string.`);
    }
    return {
      package: r.package,
      kind: r.kind as Rule['kind'],
      alternative: r.alternative,
      savingRatio: r.savingRatio,
      ...(r.note !== undefined ? { note: r.note as string } : {}),
    };
  });
}

/** The built-in rules shipped in `rules.json`. */
export const builtinRules: readonly Rule[] = parseRules(rulesJson);
