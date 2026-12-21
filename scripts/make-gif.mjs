// Makes docs/demo.gif: renders the CLI's coloured output as a terminal window in
// HTML, screenshots each animation frame with a headless Chromium browser (Edge or
// Chrome) and assembles the frames into a GIF with ffmpeg.
//
//   npm run build
//   ANALYZE=true npx next build --webpack     # in examples/next-demo
//   npm run demo:gif                           # → docs/demo.gif
//
// Without arguments it runs `bundle-blame --top 3` in examples/next-demo itself.
// To render other output: node scripts/make-gif.mjs <captured.ansi> <out.gif>
// (capture with FORCE_COLOR=1 so the colours are kept).
//
// Needs ffmpeg on PATH. The browser is found in the usual places, or set BROWSER
// to its executable.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const COMMAND = 'npx bundle-blame --top 3';
const TITLE = 'my-next-app';
const WIDTH = 1180;
const HEIGHT = 760;

const BROWSERS = [
  process.env.BROWSER,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/microsoft-edge',
].filter(Boolean);

const browser = BROWSERS.find((path) => existsSync(path));
if (!browser) {
  console.error('No Edge or Chrome found. Set BROWSER to the path of a Chromium-based browser.');
  process.exit(1);
}

/** The CLI's coloured output in the Next demo, as the GIF shows it. */
function captureNextDemo() {
  const cli = join(ROOT, 'dist', 'cli.js');
  const demo = join(ROOT, 'examples', 'next-demo');
  if (!existsSync(cli)) throw new Error('dist/cli.js is missing: run npm run build first.');
  if (!existsSync(join(demo, '.next', 'analyze', 'client-stats.json'))) {
    throw new Error('Build the Next demo with stats first: ANALYZE=true npx next build --webpack (in examples/next-demo).');
  }
  const env = { ...process.env, FORCE_COLOR: '1' };
  delete env.NO_COLOR;
  return execFileSync(process.execPath, [cli, '--top', '3'], { cwd: demo, env, encoding: 'utf8' });
}

const [ansiFile, outGif = join(ROOT, 'docs', 'demo.gif')] = process.argv.slice(2);
const raw = (ansiFile ? readFileSync(ansiFile, 'utf8') : captureNextDemo())
  .replace(/^\uFEFF/, '')
  .replace(/\r/g, '')
  .trimEnd();
// Show Windows paths the way users on every system see them.
const lines = raw
  .split('\n')
  .map((l) => (l.replace(/\x1b\[[0-9;]*m/g, '').startsWith('Reading ') ? l.replace(/\\/g, '/') : l));

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** ANSI SGR → HTML spans (bold, dim, cyan, green, red, yellow). */
function ansiToHtml(line) {
  const state = { bold: false, dim: false, color: null };
  let html = '';
  let open = false;
  for (const part of line.split(/(\x1b\[[0-9;]*m)/)) {
    const m = /^\x1b\[([0-9;]*)m$/.exec(part);
    if (m) {
      for (const code of m[1].split(';').map(Number)) {
        if (code === 0) Object.assign(state, { bold: false, dim: false, color: null });
        else if (code === 1) state.bold = true;
        else if (code === 2) state.dim = true;
        else if (code === 22) Object.assign(state, { bold: false, dim: false });
        else if (code === 39) state.color = null;
        else if (code >= 30 && code <= 37) state.color = code;
      }
      continue;
    }
    if (!part) continue;
    const cls = [state.bold && 'b', state.dim && 'd', state.color && `c${state.color}`].filter(Boolean).join(' ');
    html += cls ? `<span class="${cls}">${esc(part)}</span>` : esc(part);
    open = true;
  }
  return open ? html : '&nbsp;';
}

const plainLen = (s) => s.replace(/\x1b\[[0-9;]*m/g, '').length;

/** One div per line; wrapped text lines up under the line's own indent (and after "💡 "). */
function lineHtml(line) {
  const plain = line.replace(/\x1b\[[0-9;]*m/g, '');
  const indent = plain.length - plain.trimStart().length;
  const hang = plain.trimStart().startsWith('💡') ? 3 : 0;
  const trimmed = line.replace(/^((?:\x1b\[[0-9;]*m)*) +/, '$1');
  return `<div class="l" style="padding-left:${indent + hang}ch;text-indent:-${hang}ch">${ansiToHtml(trimmed)}</div>`;
}

// Frames: [typed characters, output lines shown, duration in seconds].
const frames = [[0, 0, 0.8]];
for (let i = 2; i <= COMMAND.length; i += 2) frames.push([i, 0, 0.07]);
frames.push([COMMAND.length, 0, 0.5]);
// Reveal the output in natural chunks: the header, then one package block at a time.
const blockEnds = [];
lines.forEach((l, i) => {
  if (plainLen(l) === 0) blockEnds.push(i + 1);
});
blockEnds.push(lines.length);
for (const end of blockEnds) frames.push([COMMAND.length, end, 0.45]);
frames[frames.length - 1][2] = 5;

const css = `
  * { box-sizing: border-box; margin: 0; }
  html, body { width: ${WIDTH}px; height: ${HEIGHT}px; background: #0d1117; overflow: hidden; }
  .win { position: absolute; inset: 18px; border-radius: 10px; background: #161b22; border: 1px solid #30363d;
         box-shadow: 0 10px 30px rgba(0,0,0,.5); overflow: hidden; }
  .bar { height: 34px; display: flex; align-items: center; gap: 8px; padding: 0 14px; background: #21262d; }
  .dot { width: 12px; height: 12px; border-radius: 50%; }
  .title { flex: 1; text-align: center; color: #8b949e; font: 13px 'Segoe UI', sans-serif; margin-right: 60px; }
  .term { padding: 14px 18px; color: #e6edf3; font: 14px/1.5 'Cascadia Mono', Consolas, 'Segoe UI Emoji', monospace; }
  .l { white-space: pre-wrap; }
  .b { font-weight: 700; } .d { color: #7d8590; } .b.d { color: #9da7b3; }
  .c36 { color: #39c5cf; } .c32 { color: #3fb950; } .c31 { color: #f85149; } .c33 { color: #d29922; }
  .p { color: #3fb950; } .cur { display: inline-block; width: .6em; height: 1.1em; background: #e6edf3; vertical-align: text-bottom; }
`;

function page(typed, shown) {
  const cursor = shown === 0 ? '<span class="cur"></span>' : '';
  const out = lines.slice(0, shown).map(lineHtml).join('');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${css}</style></head><body>
<div class="win"><div class="bar"><span class="dot" style="background:#ff5f56"></span><span class="dot" style="background:#ffbd2e"></span><span class="dot" style="background:#27c93f"></span><span class="title">${TITLE}</span></div>
<div class="term"><div class="l"><span class="p">$</span> ${esc(COMMAND.slice(0, typed))}${cursor}</div>${shown > 0 ? '<div class="l">&nbsp;</div>' : ''}${out}</div></div>
</body></html>`;
}

/** Blocks for `ms` milliseconds (the script is sequential anyway). */
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

const work = mkdtempSync(join(tmpdir(), 'bundle-blame-gif-'));
try {
  const list = [];
  frames.forEach(([typed, shown, duration], i) => {
    const html = join(work, `f${String(i).padStart(3, '0')}.html`);
    const png = join(work, `f${String(i).padStart(3, '0')}.png`);
    writeFileSync(html, page(typed, shown));
    execFileSync(
      browser,
      [
        '--headless=new',
        '--disable-gpu',
        '--hide-scrollbars',
        '--force-device-scale-factor=1',
        `--window-size=${WIDTH},${HEIGHT}`,
        `--screenshot=${png}`,
        pathToFileURL(html).href,
      ],
      { stdio: 'ignore' },
    );
    // The browser can exit before the screenshot is on disk: wait for it (up to 10 s).
    for (let t = 0; t < 200 && !(existsSync(png) && statSync(png).size > 0); t++) sleep(50);
    if (!existsSync(png)) throw new Error(`The browser wrote no screenshot for frame ${i}.`);
    list.push(`file '${png.replace(/\\/g, '/')}'`, `duration ${duration}`);
  });
  // The concat demuxer needs the last file repeated for its duration to count.
  list.push(list[list.length - 2]);
  writeFileSync(join(work, 'list.txt'), list.join('\n') + '\n');

  const concat = ['-f', 'concat', '-safe', '0', '-i', join(work, 'list.txt')];
  const palette = join(work, 'palette.png');
  execFileSync('ffmpeg', ['-y', '-v', 'error', ...concat, '-vf', 'palettegen=stats_mode=full', palette]);
  mkdirSync(join(outGif, '..'), { recursive: true });
  execFileSync('ffmpeg', ['-y', '-v', 'error', ...concat, '-i', palette, '-lavfi', 'paletteuse=dither=none', '-loop', '0', outGif]);
  console.log(`${frames.length} frames → ${outGif}`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
