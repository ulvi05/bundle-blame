import { readFileSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import type { BundleGraph, GraphModule, SizeKind } from './graph.js';

/*
 * Real sizes for every bundler. The bundlers measure modules at different stages
 * (webpack before minification, Rollup after tree-shaking, esbuild in the output),
 * so their numbers cannot be compared. The files the build wrote can: this reads
 * each JavaScript output file, takes its size on disk and its gzip size, and shares
 * both out between the modules in it, in proportion to their size as the bundler
 * reported it. The total is measured; the per-module split is an estimate.
 */

export interface MeasureResult {
  graph: BundleGraph;
  /** Why the graph keeps the bundler's own sizes; null when it was measured. */
  warning: string | null;
}

export interface MeasureOptions {
  /** The bundle data file the graph was read from. */
  dataFile: string;
  /** The project the bundle data belongs to. */
  projectRoot: string;
}

/** gzip level 9, as `gzip -9` and most size tools use. */
export function gzipSize(buffer: Buffer): number {
  return gzipSync(buffer, { level: 9 }).length;
}

const RAW_NAMES: Record<Exclude<SizeKind, 'gzip' | 'compressed'>, string> = {
  stat: 'webpack stat sizes',
  rendered: 'rendered sizes',
  output: 'output sizes',
};

function rawName(kind: SizeKind): string {
  if (kind === 'gzip') return 'gzip sizes';
  if (kind === 'compressed') return 'compressed sizes';
  return RAW_NAMES[kind];
}

/** Folders the output paths may be relative to, most likely first. */
function candidateDirs(graph: BundleGraph, { dataFile, projectRoot }: MeasureOptions): string[] {
  const dataDir = dirname(dataFile);
  const dirs = [
    graph.outputDir ? resolve(dataDir, graph.outputDir) : null,
    dataDir,
    // Next.js writes the stats to .next/analyze/; chunk files are relative to .next.
    dirname(dataDir),
    projectRoot,
  ];
  return [...new Set(dirs.filter((d): d is string => d !== null))];
}

function readAll(dir: string, files: string[]): Map<string, Buffer> | null {
  const contents = new Map<string, Buffer>();
  for (const file of files) {
    try {
      contents.set(file, readFileSync(isAbsolute(file) ? file : join(dir, file)));
    } catch {
      return null;
    }
  }
  return contents;
}

/**
 * Replaces the bundler's module sizes with the gzip size of the output files
 * (`size`) and their size on disk (`outputSize`). When the graph lists no output
 * files, or they are not on disk (deleted, or the data is from another build),
 * the graph is returned unchanged with a warning that says why.
 */
export function measureOutputs(graph: BundleGraph, options: MeasureOptions): MeasureResult {
  const keep = (reason: string): MeasureResult => ({
    graph,
    warning: `${reason}, so sizes are ${rawName(graph.sizeKind)}, not gzip.`,
  });

  if (graph.sizeKind === 'gzip' || graph.sizeKind === 'compressed') return { graph, warning: null };
  const outputs = graph.outputs ?? [];
  if (outputs.length === 0) {
    return keep(
      graph.outputs === undefined
        ? 'The bundle data does not list its output files (rebuild with this version of bundle-blame)'
        : 'The bundle data does not list any JavaScript output files',
    );
  }

  const files = outputs.map((o) => o.file);
  let contents: Map<string, Buffer> | null = null;
  for (const dir of candidateDirs(graph, options)) {
    contents = readAll(dir, files);
    if (contents) break;
  }
  if (!contents) {
    const missing = `The output files are not on disk (looked for ${files[0]})`;
    if (graph.modules.some((m) => m.compressedSize !== undefined)) return useCompressedSizes(graph, missing);
    return keep(`${missing}; rebuild, then run bundle-blame again`);
  }

  const known = new Set(graph.modules.map((m) => m.id));
  const gzip = new Map<string, number>();
  const onDisk = new Map<string, number>();
  const add = (map: Map<string, number>, id: string, bytes: number): void => {
    map.set(id, (map.get(id) ?? 0) + bytes);
  };
  /** Files with no known module in them (e.g. the webpack runtime): they still ship. */
  const unattributed: GraphModule[] = [];

  for (const output of outputs) {
    const buffer = contents.get(output.file)!;
    const fileGzip = gzipSize(buffer);
    const weights = Object.entries(output.modules).filter(([id, w]) => w > 0 && known.has(id));
    const total = weights.reduce((sum, [, w]) => sum + w, 0);
    if (total === 0) {
      unattributed.push({
        id: `output:${output.file}`,
        name: output.file,
        path: '',
        size: fileGzip,
        outputSize: buffer.length,
        importers: [],
        entries: [],
      });
      continue;
    }
    for (const [id, weight] of weights) {
      add(gzip, id, (fileGzip * weight) / total);
      add(onDisk, id, (buffer.length * weight) / total);
    }
  }

  const modules = graph.modules.map((m) => ({
    ...m,
    size: Math.round(gzip.get(m.id) ?? 0),
    outputSize: Math.round(onDisk.get(m.id) ?? 0),
  }));
  return { graph: { ...graph, sizeKind: 'gzip', modules: [...modules, ...unattributed] }, warning: null };
}

/**
 * Without the output files, the bundler's own per-module compressed sizes are the
 * next best thing (Turbopack reports them). Each module is compressed on its own,
 * so the total is a little above the gzip size of the whole files.
 */
function useCompressedSizes(graph: BundleGraph, missing: string): MeasureResult {
  const modules = graph.modules.map((m) => ({ ...m, size: m.compressedSize ?? 0, outputSize: m.size }));
  const rebuild = graph.bundler === 'turbopack' ? 'run next build' : 'rebuild';
  return {
    graph: { ...graph, sizeKind: 'compressed', modules },
    warning: `${missing}, so sizes are compressed sizes, not gzip; ${rebuild}, then run bundle-blame again, for gzip sizes.`,
  };
}
