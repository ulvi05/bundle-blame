import { existsSync, readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

export interface PackageJson {
  name?: string;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
}

export function hasDependency(pkg: PackageJson | null, name: string): boolean {
  if (!pkg) return false;
  return [pkg.dependencies, pkg.devDependencies, pkg.peerDependencies].some(
    (deps) => deps !== undefined && Object.hasOwn(deps, name),
  );
}

/**
 * The folder of the closest package.json at or above `startDir`, or null.
 * For bundle data inside a project (`.next/analyze/…`, `dist/meta.json`) this
 * is the project root, which webpack and esbuild paths are relative to.
 */
export function findProjectRoot(startDir: string): string | null {
  for (let dir = resolve(startDir); ; dir = dirname(dir)) {
    if (isProjectPackageJson(join(dir, 'package.json'))) return dir;
    if (dirname(dir) === dir) return null;
  }
}

/**
 * Build tools write marker package.json files that only set the module type
 * (Next writes `.next/package.json` = `{"type":"commonjs"}`). A project's own
 * package.json has a name, dependencies or scripts.
 */
function isProjectPackageJson(file: string): boolean {
  if (!existsSync(file)) return false;
  try {
    const pkg = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
    return ['name', 'dependencies', 'devDependencies', 'scripts'].some((key) => key in pkg);
  } catch {
    return false;
  }
}

/** The closest package.json at or above `startDir`, or null if none can be read. */
export async function readNearestPackageJson(startDir: string): Promise<PackageJson | null> {
  for (let dir = startDir; ; dir = dirname(dir)) {
    try {
      return JSON.parse(await readFile(join(dir, 'package.json'), 'utf8')) as PackageJson;
    } catch {
      // Missing or unreadable: keep walking up.
    }
    if (dirname(dir) === dir) return null;
  }
}
