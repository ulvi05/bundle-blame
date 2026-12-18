import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { findProjectRoot, hasDependency } from '../../src/core/package-json.js';

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('findProjectRoot', () => {
  it('walks up from the bundle data to the folder with package.json', () => {
    const root = mkdtempSync(join(tmpdir(), 'bundle-blame-root-'));
    dirs.push(root);
    writeFileSync(join(root, 'package.json'), '{"name":"app"}');
    const analyze = join(root, '.next', 'analyze');
    mkdirSync(analyze, { recursive: true });
    // Next writes this marker; it is not the project's package.json.
    writeFileSync(join(root, '.next', 'package.json'), '{"type":"commonjs"}');

    expect(findProjectRoot(analyze)).toBe(root);
    expect(findProjectRoot(root)).toBe(root);
  });
});

describe('hasDependency', () => {
  it('looks in dependencies, devDependencies and peerDependencies', () => {
    expect(hasDependency({ devDependencies: { next: '16' } }, 'next')).toBe(true);
    expect(hasDependency({ dependencies: { react: '19' } }, 'next')).toBe(false);
    expect(hasDependency(null, 'next')).toBe(false);
  });
});
