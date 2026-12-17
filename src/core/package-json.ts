import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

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
