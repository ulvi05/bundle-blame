/** Programmatic API: `import { loadInput, analyze } from '@ulvidev/bundle-why'`. */

export { advise } from './advice/advise.js';
export type { AdviseOptions } from './advice/advise.js';
export type { Suggestion, SuggestionKind } from './advice/types.js';
export { analyze } from './analyze.js';
export type { AnalyzeOptions, PackageReport, Report } from './analyze.js';
export { builtinRules, parseRules } from './rules/index.js';
export type { Rule } from './rules/index.js';
export { scanImports } from './scan/imports.js';
export type { ImportKind, ImportSite } from './scan/imports.js';
export { BARREL_MIN_REEXPORTS, scanSources } from './scan/files.js';
export type { SourceScan } from './scan/files.js';
export { adapterFor, adapters } from './adapters/index.js';
export type { Adapter } from './adapters/index.js';
export { esbuildToGraph } from './adapters/esbuild.js';
export type { Metafile } from './adapters/esbuild.js';
export { webpackToGraph } from './adapters/webpack.js';
export type { WebpackStats } from './adapters/webpack.js';
export { findChain } from './core/chain.js';
export { InputError } from './core/errors.js';
export { GRAPH_FORMAT, GRAPH_VERSION, createGraph } from './core/graph.js';
export type { BundleGraph, GraphEntry, GraphModule, SizeKind } from './core/graph.js';
export { packageNameFromPath, packageNameFromSpecifier } from './core/package-name.js';
export { CANDIDATE_FILES, loadInput } from './load.js';
export type { LoadedInput } from './load.js';
export { defaultPreset, nextPreset, presets, resolvePreset } from './presets/index.js';
export type { Preset, PresetContext } from './presets/index.js';
export { renderTerminal } from './report/terminal.js';
