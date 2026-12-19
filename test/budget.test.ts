import { describe, expect, it } from 'vitest';
import { analyze } from '../src/analyze.js';
import { checkBudget, parseSize } from '../src/budget.js';
import { InputError } from '../src/core/errors.js';
import { createGraph } from '../src/core/graph.js';
import { formatBudget } from '../src/report/terminal.js';
import { mod } from './helpers.js';

const plain = (s: string): string => s.replace(/\x1b\[[0-9;]*m/g, '');

describe('parseSize', () => {
  it('reads kb, mb and plain bytes, in any case and with spaces', () => {
    expect(parseSize('300kb')).toBe(300 * 1024);
    expect(parseSize('300 KB')).toBe(300 * 1024);
    expect(parseSize('1.5mb')).toBe(1.5 * 1024 * 1024);
    expect(parseSize('250000')).toBe(250000);
    expect(parseSize('512b')).toBe(512);
  });

  it('rejects anything that is not a positive size', () => {
    for (const bad of ['', 'big', '300gb', '-1kb', '0', '1,5mb']) {
      expect(() => parseSize(bad), bad).toThrow(InputError);
    }
  });
});

describe('checkBudget', () => {
  const report = analyze(
    createGraph(
      'esbuild',
      'output',
      [
        mod({ id: 'main', name: 'src/main.js', path: '/p/src/main.js', size: 1000, entries: ['main'] }),
        mod({ id: 'm', name: 'moment', path: '/p/node_modules/moment/moment.js', size: 9000, importers: ['main'], entries: ['main'] }),
      ],
      [{ name: 'main', moduleId: 'main' }],
    ),
  );

  it('compares the whole bundle with the limit', () => {
    expect(report.totalSize).toBe(10000);
    expect(checkBudget(report, 10000)).toEqual({ max: 10000, size: 10000, sizeKind: 'output', exceeded: false });
    expect(checkBudget(report, 9999).exceeded).toBe(true);
  });

  it('prints within / over, by how much, and which size it compared', () => {
    expect(plain(formatBudget(checkBudget(report, 20000)))).toBe(
      '✔ Bundle size 9.8 KB is within the --max limit of 19.5 KB (output file size, before gzip)',
    );
    expect(plain(formatBudget(checkBudget(report, 8192)))).toBe(
      '✖ Bundle size 9.8 KB is over the --max limit of 8.0 KB by 1.8 KB (output file size, before gzip)',
    );
  });
});
