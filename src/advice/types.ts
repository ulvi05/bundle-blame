export type SuggestionKind =
  /** A known heavy package should be replaced by a lighter one (from a rule). */
  | 'replace'
  /** A known package should be imported member by member (from a rule). */
  | 'narrow-import'
  /** `import * as X` of a package with no rule: loads every export. */
  | 'namespace-import'
  /** A barrel file re-exports many modules, so importing from it pulls them all in. */
  | 'barrel';

export interface Suggestion {
  kind: SuggestionKind;
  /** One line for people, in English. */
  message: string;
  /** Estimated share of the package size that is saved, 0..1. An estimate, not a measurement. */
  savingRatio?: number;
  /** `savingRatio` applied to the package size, in bytes. */
  savingBytes?: number;
  /** Path of the source file the suggestion is about, relative to the project root. */
  file?: string;
  /** 1-based line in `file`. */
  line?: number;
}
