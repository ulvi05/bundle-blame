import { InputError } from '../core/errors.js';
import {
  createGraph,
  isJavaScriptFile,
  type BundleGraph,
  type GraphEntry,
  type GraphModule,
  type GraphOutput,
} from '../core/graph.js';
import { isObject, type Adapter } from './types.js';

/* The esbuild metafile (`metafile: true` / `--metafile=meta.json`). */

export interface MetafileImport {
  path: string;
  kind?: string;
  external?: boolean;
}

export interface MetafileInput {
  bytes: number;
  imports?: MetafileImport[];
}

export interface MetafileOutput {
  bytes: number;
  inputs?: Record<string, { bytesInOutput: number }>;
  imports?: MetafileImport[];
  /** Set on outputs generated for an entry point (including dynamic-import entries). */
  entryPoint?: string;
}

export interface Metafile {
  inputs: Record<string, MetafileInput>;
  outputs: Record<string, MetafileOutput>;
}

/** Inputs may carry an esbuild namespace, e.g. `(disabled):fs`; those have no file path. */
function filePath(input: string): string {
  return /^[\w-]+:/.test(input) && !/^[a-z]:[\\/]/i.test(input) ? '' : input.replace(/\\/g, '/');
}

function isCodeOutput(path: string): boolean {
  return !path.endsWith('.map');
}

export function esbuildToGraph(meta: Metafile): BundleGraph {
  const modules = new Map<string, GraphModule>();
  const moduleFor = (input: string): GraphModule => {
    let m = modules.get(input);
    if (!m) {
      m = { id: input, name: input, path: filePath(input), size: 0, importers: [], entries: [] };
      modules.set(input, m);
    }
    return m;
  };

  for (const input of Object.keys(meta.inputs)) moduleFor(input);

  for (const [input, data] of Object.entries(meta.inputs)) {
    for (const imp of data.imports ?? []) {
      if (imp.external || imp.path === input) continue;
      const target = modules.get(imp.path);
      if (target && !target.importers.includes(input)) target.importers.push(input);
    }
  }

  const outputs = Object.entries(meta.outputs).filter(([path]) => isCodeOutput(path));
  for (const [, output] of outputs) {
    for (const [input, { bytesInOutput }] of Object.entries(output.inputs ?? {})) {
      moduleFor(input).size += bytesInOutput;
    }
  }

  // An entry ships its own output plus every output it imports, statically or lazily.
  const outputByPath = new Map(outputs);
  const entries: GraphEntry[] = [];
  for (const [path, output] of outputs) {
    if (!output.entryPoint) continue;
    const name = output.entryPoint;
    entries.push({ name, moduleId: modules.has(name) ? name : null });

    const seen = new Set<string>([path]);
    const stack = [path];
    while (stack.length > 0) {
      const current = outputByPath.get(stack.pop()!)!;
      for (const input of Object.keys(current.inputs ?? {})) {
        const m = moduleFor(input);
        if (!m.entries.includes(name)) m.entries.push(name);
      }
      for (const imp of current.imports ?? []) {
        if (!imp.external && outputByPath.has(imp.path) && !seen.has(imp.path)) {
          seen.add(imp.path);
          stack.push(imp.path);
        }
      }
    }
  }

  // Output paths are relative to esbuild's working folder, which the metafile does not record.
  const files: GraphOutput[] = outputs
    .filter(([path]) => isJavaScriptFile(path))
    .map(([path, output]) => ({
      file: path,
      modules: Object.fromEntries(Object.entries(output.inputs ?? {}).map(([input, v]) => [input, v.bytesInOutput])),
    }));
  return createGraph('esbuild', 'output', [...modules.values()], entries, { outputs: files });
}

export const esbuildAdapter: Adapter = {
  name: 'esbuild metafile',
  detect: (json) => isObject(json) && isObject(json.inputs) && isObject(json.outputs),
  toGraph: (json) => {
    const meta = json as Metafile;
    if (Object.keys(meta.outputs).length === 0) {
      throw new InputError('The esbuild metafile has no outputs. Was the build run with bundle: true?');
    }
    return esbuildToGraph(meta);
  },
};
