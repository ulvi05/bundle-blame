import type { BundleGraph, GraphModule } from '../core/graph.js';
import type { PackageJson } from '../core/package-json.js';

export interface PresetContext {
  graph: BundleGraph;
  /** The analysed project's package.json, if one was found. */
  packageJson: PackageJson | null;
}

/** Framework knowledge layered on top of a bundler-neutral graph. */
export interface Preset {
  name: string;
  /** Heading for the list of entries that ship a package, e.g. `Pages`. */
  entriesTitle: string;
  /** Packages every app of this framework ships; hidden unless --all. */
  frameworkPackages: ReadonlySet<string>;
  /** Display label for an entry, or null for entries that are not user-facing. */
  entryLabel(entry: string): string | null;
  /** Modules to leave out of chains, e.g. framework loaders that only start an entry. */
  isTransparent(module: GraphModule): boolean;
  /** Whether the preset applies to this project (used by `--preset auto`). */
  matches(context: PresetContext): boolean;
}
