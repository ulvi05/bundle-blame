import type { Preset } from './types.js';

/** No framework knowledge: entries keep their bundler names, nothing is hidden. */
export const defaultPreset: Preset = {
  name: 'none',
  entriesTitle: 'Entries',
  frameworkPackages: new Set(),
  entryLabel: (entry) => entry,
  isTransparent: () => false,
  matches: () => true,
};
