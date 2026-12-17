import { afterEach, describe, expect, it, vi } from 'vitest';
import { TURBOPACK_WARNING, withBundleWhy, type NextConfigLike } from '../../src/integrations/next.js';

const saved = process.env.TURBOPACK;

afterEach(() => {
  if (saved === undefined) delete process.env.TURBOPACK;
  else process.env.TURBOPACK = saved;
  vi.restoreAllMocks();
});

describe('withBundleWhy', () => {
  it('leaves the config unchanged when disabled', () => {
    const config = { reactStrictMode: true };
    expect(withBundleWhy(config, { enabled: false })).toBe(config);
  });

  it('adds a webpack function for webpack builds', () => {
    delete process.env.TURBOPACK;
    const result: NextConfigLike = withBundleWhy({ reactStrictMode: true }, { enabled: true });
    expect(result.reactStrictMode).toBe(true);
    expect(typeof result.webpack).toBe('function');
  });

  it('under Turbopack, keeps the config unchanged and warns once', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    process.env.TURBOPACK = 'auto';
    const config = { reactStrictMode: true };

    expect(withBundleWhy(config, { enabled: true })).toBe(config);
    expect(withBundleWhy(config, { enabled: true })).toBe(config);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(TURBOPACK_WARNING);
  });
});
