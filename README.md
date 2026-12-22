# bundle-blame

[![npm](https://img.shields.io/npm/v/bundle-blame)](https://www.npmjs.com/package/bundle-blame)
[![CI](https://github.com/ulvi05/bundle-blame/actions/workflows/ci.yml/badge.svg)](https://github.com/ulvi05/bundle-blame/actions/workflows/ci.yml)
[![license](https://img.shields.io/npm/l/bundle-blame)](LICENSE)

**Why is your bundle so big?** `bundle-blame` finds the heaviest packages in your bundle, shows the import chain that pulled each one in, and tells you how to fix it.

Works with **webpack, Next.js (webpack and Turbopack), Vite, Rollup and esbuild**.

![bundle-blame explaining a Next.js bundle: react-icons, lodash and moment, each with its import chain and a fix suggestion](https://raw.githubusercontent.com/ulvi05/bundle-blame/main/docs/demo.gif)

Treemap tools such as `webpack-bundle-analyzer` show *what* is big. `bundle-blame` explains *why* it is there and *what to do* about it:

- **Size**: how much each package adds to what the browser downloads (gzip), and its share of the bundle. The same in every bundler.
- **Chain**: the shortest import path from a page or entry to the package (`/dashboard ▸ components/DateCell.jsx → moment`).
- **Fix**: a concrete suggestion with the file and line to change, and an estimated saving (`💡 Replace moment with dayjs`).

## Quick start

```bash
# 1. Install
npm install --save-dev bundle-blame

# 2. Build your app with bundle data (see "Generate the bundle data" below)
ANALYZE=true npx next build --webpack

# 3. Ask why
npx bundle-blame
```

Requires Node.js 20.19 or later. To try it without installing, skip step 1: `npx bundle-blame` downloads it on the fly.

`bundle-blame` finds the bundle data file by itself and detects its format from the content.

## Generate the bundle data

<details open>
<summary><b>Next.js with Turbopack</b> (Next.js 16.4 or later)</summary>

No config change is needed:

```bash
npx next build        # the output files, for gzip sizes
npx next analyze -o   # saves an analysis of the build in .next/diagnostics/analyze
npx bundle-blame
```

`bundle-blame` runs `next analyze export` with your project's Next.js to read the analysis. It covers the code that reaches the browser, from server components through client components to packages.

Run `next build` before `next analyze`: the analysis does not write the chunk files that gzip sizes are measured from. Without them, the report shows Turbopack's own compressed size of each module, a little above gzip (see [Reading the report](#reading-the-report)).

</details>

<details>
<summary><b>Next.js with webpack</b></summary>

```js
// next.config.mjs
import { withBundleBlame } from 'bundle-blame/next';

export default withBundleBlame({
  // your existing config
});
```

```bash
ANALYZE=true npx next build --webpack            # macOS / Linux
$env:ANALYZE="true"; npx next build --webpack    # Windows PowerShell
```

The stats file is written to `.next/analyze/client-stats.json`. Without `ANALYZE=true` (or `BUNDLE_BLAME=true`), your config is not changed.

> Next 16 builds with Turbopack by default, and Turbopack does not produce webpack stats. That is why `--webpack` is needed here. If you forget it, the build still succeeds, `withBundleBlame` prints a warning, and `bundle-blame` tells you what to run.

</details>

<details>
<summary><b>Vite / Rollup</b></summary>

```js
// vite.config.js (or rollup.config.js)
import { bundleBlame } from 'bundle-blame/plugin';

export default {
  plugins: [bundleBlame()],
};
```

On every build the plugin writes the module graph to `bundle-blame.json` in the project root. It is not written to `dist/`, so it is never deployed; add it to `.gitignore`.

Options: `fileName` (a different output path) and `includeSsr` (also write for Vite SSR builds).

</details>

<details>
<summary><b>esbuild</b></summary>

```bash
esbuild src/main.js --bundle --outdir=dist --metafile=meta.json
```

With the JavaScript API, pass `metafile: true` and save `result.metafile` as JSON.

</details>

<details>
<summary><b>Plain webpack</b></summary>

```bash
webpack --json > stats.json
```

The stats must include `reasons`. The exact options are exported as `STATS_OPTIONS` from `bundle-blame/next`.

</details>

## Usage

```bash
npx bundle-blame                    # find the bundle data and explain it
npx bundle-blame meta.json --top 20 # a specific file, more packages
npx bundle-blame --json > report.json
```
| Option | Description |
| --- | --- |
| `[input]` | a webpack stats file, an esbuild metafile, `bundle-blame.json`, a Next.js analysis folder or a saved `next analyze export` (JSON Lines) |
| `--top <n>` | how many packages to show (default: 10) |
| `--preset <name>` | `auto` (default), `next` or `none` |
| `--all` | also show the framework packages hidden by the preset |
| `--json` | print the report as JSON |
| `--max <size>` | exit with code 1 when the bundle is larger than `size` (`300kb`, `1.5mb`, or bytes); see [CI](#ci) |
| `--raw` | show the bundler's own sizes instead of gzip sizes (see [Reading the report](#reading-the-report)) |
| `--markdown` | print the report as Markdown, e.g. for a pull request comment |
| `--compare <report>` | show the change against an earlier report saved with `--json` (new, removed, grown and shrunk packages) |

`bundle-blame mcp [--cwd <dir>]` starts the [MCP server](#mcp-server) instead of printing a report.

Without `[input]`, a Next.js analysis in `.next/diagnostics/analyze` is read when it is newer than `.next/analyze/client-stats.json`. Otherwise these files are tried in order: `.next/analyze/client-stats.json`, `bundle-blame.json`, `stats.json`, `dist/stats.json`, `build/stats.json`, `meta.json`, `metafile.json`, `dist/meta.json`, `dist/metafile.json`.

If none is found, `bundle-blame` looks at the project and says what is missing: a Turbopack build without an analysis, `withBundleBlame()` in `next.config`, `bundleBlame()` in the Vite or Rollup config, or an esbuild metafile.

## CI

### Pull request comments (GitHub Action)

The action builds the pull request and its base branch, and keeps one comment on the pull request up to date: the bundle size and its change, the packages that came, went, grew or shrank, the heaviest packages with their import chains, and the fix suggestions.

```yaml
# .github/workflows/bundle.yml
name: Bundle
on: pull_request

permissions:
  contents: read
  pull-requests: write # to comment

jobs:
  bundle:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
      - run: npm ci
      - uses: ulvi05/bundle-blame@v0.3.0
        with:
          build: npx next build && npx next analyze -o # or: npm run build
          max: 300kb # optional: fail the job over this gzip size
```

The comment looks like this:

> **634.4 KB** gzip · **+22.7 KB (+3.7%)** vs base · 1.91 MB on disk · 5 packages · turbopack · ✅ Within the 700.0 KB limit
>
> | Package | Before (gzip) | After (gzip) | Change |
> | --- | ---: | ---: | ---: |
> | **lodash** | — | 24.6 KB | 🆕 +24.6 KB |
> | **dayjs** | 2.8 KB | — | 🗑️ −2.8 KB |
> | **react-icons** | 417.3 KB | 418.7 KB | 🔺 +1.5 KB |

followed by the heaviest packages and the fix suggestions.

| Input | Default | Description |
| --- | --- | --- |
| `build` | (required) | command that builds the app with bundle data, run in `working-directory` (see [Generate the bundle data](#generate-the-bundle-data)) |
| `install` | `npm ci` | command that installs dependencies in the checkout of the base branch, run in the repository root |
| `working-directory` | `.` | folder of the app |
| `input` | | bundle data file, when it is not found automatically |
| `max` | | fail the job when the bundle is larger, e.g. `300kb` |
| `top` | `10` | how many packages the comment lists |
| `compare` | `true` | build the base branch and show the change |
| `base-report` | | a base report saved with `--json`, instead of building the base branch |
| `comment` | `true` | post the comment; the report is always in the job summary |
| `cli` | | command that runs bundle-blame (default: this action's version from npm) |

Outputs: `size`, `size-kind`, `delta`, `exceeded`, `report` (JSON path) and `markdown` (comment path).

The base branch is built in a separate worktree, so the job takes about twice as long as one build. Pull requests from forks get a read-only token from GitHub: for them, the report is only in the job summary. The action does not use `pull_request_target`, which would run the fork's code with a write token.

### Other CI

`--markdown` and `--compare` work on any CI. Save a report of the base branch with `--json`, then compare:

```bash
npx bundle-blame --json > base.json                         # on the base branch
npx bundle-blame --markdown --compare base.json > report.md  # on the change
```

### A size limit

Fail the build when the bundle grows past a limit:

```bash
npx bundle-blame --max 300kb
```

The limit is a gzip size: what the browser downloads. The full report is printed as usual, followed by one line:

```
✖ Bundle size 48.1 KB is over the --max limit of 40.0 KB by 8.1 KB (gzip size of the output files)
```

The exit code is 1 when the bundle is over the limit and 0 when it is within it, so the CI step fails or passes with it. The limit is compared with the bundle size in the report header: the gzip size of all JavaScript files the build wrote. Run `bundle-blame --max` after the build, while those files are still there. If they are not (see [Reading the report](#reading-the-report)), the limit is compared with the bundler's own size and the line says so. With `--json`, the result is in the `budget` field.

GitHub Actions, for a Next.js app:

```yaml
- run: npm ci
- run: npx next build --webpack
  env:
    ANALYZE: 'true'
- run: npx bundle-blame --max 300kb
```

## MCP server

`bundle-blame mcp` lets an AI agent (Claude Code, Cursor, VS Code, Claude Desktop, …) answer questions like *"why is my bundle big?"*, *"what makes /dashboard heavy?"* or *"who pulls in moment?"* from your real bundle data, instead of guessing.

```
your build ──▶ stats.json / meta.json / bundle-blame.json
                                │  (read on every call)
AI client ◀──stdio / MCP──▶ bundle-blame mcp
```

The server only reads: it never runs a build and never changes a file. Build your app with bundle data first (see [Generate the bundle data](#generate-the-bundle-data)); after a new build, the next question sees the new data.

**Claude Code**

```bash
claude mcp add bundle-blame -- npx -y bundle-blame mcp
```

**Cursor, Claude Desktop and other clients that use `mcpServers` JSON**

```json
{
  "mcpServers": {
    "bundle-blame": {
      "command": "npx",
      "args": ["-y", "bundle-blame", "mcp"]
    }
  }
}
```

The project folder is the folder the client starts the server in. To point it at another one, add `--cwd <dir>`: `"args": ["-y", "bundle-blame", "mcp", "--cwd", "/path/to/app"]`.

| Tool | Answers |
| --- | --- |
| `get_report` | the heaviest packages with chains and fixes (same as `--json`) |
| `explain_package` | why one package is in the bundle, wherever it ranks |
| `get_entry` | which packages one page or entry pulls in |
| `check_budget` | whether the bundle is within a size limit (same as `--max`) |

Every result says which size kind its numbers are. See [docs/mcp.md](docs/mcp.md) for the tool parameters and example questions.

## Fix suggestions

After ranking the packages, `bundle-blame` reads your source files and adds a `💡` line under each package it knows how to shrink. The line names the file and line of the import to change.

| Package | Suggestion | Estimated saving |
| --- | --- | --- |
| `moment` | replace with `dayjs` | ~80% |
| `lodash` | `lodash-es`, or per-method imports (`lodash/kebabCase`) | ~80% |
| `axios` | the native `fetch` API | ~90% |
| `date-fns` | named or subpath imports (`date-fns/format`) | ~50% |
| `react-icons` | named imports from one icon set | ~90% |

It also flags two import patterns for any package:

- **Namespace imports** (`import * as Icons from 'some-lib'`), which load every export.
- **Barrel files**: your own modules that re-export 3 or more modules. Importing one name from them pulls them all in.

Savings are estimates from a fixed ratio per rule, not measurements. Rebuild and run `bundle-blame` again to see the real result.

## Reading the report

- **Chain** is the shortest import path from an entry to the package. A package's internal files are collapsed into one step. When a package comes in through another package, that is shown too: `… → some-ui-lib → @floating-ui/dom`.
- **Pages / Entries** are the entries that carry the package. Lazily loaded chunks belong to the entry that loads them.
- **Size** is the gzip size of the JavaScript the build wrote, the same way for every bundler. Next to it is the size on disk (minified, if your build minifies).

```
 2. 🟠 lodash   24.5 KB gzip ·   68.4 KB on disk  (3.5%)
```

How it is measured: `bundle-blame` reads each output file (`.next/static/chunks/…`, `dist/assets/…`), takes its size and its gzip size (level 9), and shares both out between the modules in the file, in proportion to their size in the bundler's stats. **The bundle total is measured; each package's share is an estimate.** It is close for large packages and rougher for small ones, because code does not all compress equally.

The bundlers' own sizes are measured at different stages and cannot be compared. The same `lodash` import:

| Bundler | Bundler's own size | gzip (bundle-blame) |
| --- | --- | --- |
| webpack / Next.js | 533 KB (stat size, before minification) | 24.5 KB |
| Vite / Rollup | 177 KB (rendered size, before minification) | 26.9 KB |
| esbuild | 71 KB (bytes in the output, minified) | 24.7 KB |
| Next.js Turbopack | 68 KB (bytes in the output, minified) | 24.6 KB |

If the output files are not on disk (deleted, or the bundle data is from another build), the report shows the bundler's own sizes and a `⚠` line that says why. `--raw` shows them on purpose. For Turbopack, the fallback is Turbopack's compressed size of each module (size kind `compressed`): each module is compressed on its own, so it reads about 5% above gzip of the whole files.

**Presets.** When `package.json` depends on `next` (or Next modules appear in the graph), the `next` preset turns on by itself. It:

- shows entries as routes (`app/(admin)/dashboard/page` → `/dashboard`, `app/layout` → `/ (layout)`); Turbopack names them by route already;
- hides Next's loader modules, Turbopack's route templates and Next's internal pages (`_not-found`, `_global-error`);
- hides the framework packages `next`, `react`, `react-dom`, `scheduler` and `styled-jsx` (show them with `--all`).

## Programmatic use

```js
import { advise, analyze, loadInput, resolvePreset, scanSources } from 'bundle-blame';

const root = process.cwd();
const { graph } = await loadInput(undefined, root);
const preset = resolvePreset('auto', { graph, packageJson: null });
const report = advise(analyze(graph, { top: 5, preset }), await scanSources(graph, root), { root });

for (const p of report.packages) console.log(p.name, p.size, p.chain, p.suggestions);
```

Or run the whole pipeline the CLI runs, in one call:

```js
import { runReport } from 'bundle-blame';

const { input, format, report } = await runReport(process.cwd(), { top: 5 });
```

Every adapter produces the same `BundleGraph`: `modules` (`id`, `name`, `path`, `size`, `importers`, `entries`) and `entries`. The Vite plugin writes this format directly.

## How it works

```
webpack stats.json   ─┐                              output files (gzip)
esbuild metafile     ─┤
next analyze export  ─┼─▶ adapters ─▶ BundleGraph ─▶ measure ─▶ analyze ─▶ advise ─▶ terminal / JSON
bundle-blame.json    ─┘                 (presets)                  ▲
                                                                 │
                                                your source files (import scan)
```

```
src/
├── adapters/      webpack stats, esbuild metafile, Turbopack analysis, bundle-blame.json → BundleGraph
├── core/          bundler-independent graph, gzip measurement, chain search (BFS), package names
├── presets/       framework knowledge (next)
├── rules/         fix rules (rules.json) and their validation
├── scan/          finds the project's source files and reads their imports
├── advice/        turns rules and import patterns into suggestions
├── report/        terminal and Markdown output
├── integrations/  bundle-blame/next (withBundleBlame), bundle-blame/plugin (Vite/Rollup)
├── load.ts        finds the input file and picks the adapter
├── next-analyze.ts runs next analyze export for Turbopack builds
├── analyze.ts     groups modules into packages, ranks them, builds chains
├── compare.ts     the change against a saved report (--compare)
└── cli.ts
```

## Demos

`examples/` has a small project for each bundler: `next-demo`, `vite-demo` and `esbuild-demo`. All of them import the whole of `lodash` and `moment`. The Vite and esbuild demos also lazy-load `dayjs`, and the Next demo has a namespace import of `react-icons`. The e2e tests build the Next demo twice, with webpack and with Turbopack.

```bash
npm run build
cd examples/vite-demo && npm install && npm run build && npm run why
```

## Development

See [CONTRIBUTING.md](CONTRIBUTING.md) for how to add a fix rule or a bundler.

```bash
npm install
npm test            # unit tests (vitest)
npm run test:e2e    # installs and builds the three demos, then runs the CLI on them
npm run typecheck
npm run build       # dist/ and dist/types/
npm run demo:gif    # docs/demo.gif from the Next demo (needs ffmpeg and Edge or Chrome)
```

## Limitations

- **Turbopack needs Next.js 16.4 or later**, for `next analyze export`. With Next.js 16.1–16.3, upgrade or build with webpack. Only the client bundle is read, and only analysis format (`schema_version`) 1; a newer format stops with an error until `bundle-blame` supports it.
- **Package sizes are estimates.** The total gzip size is measured from the output files; each package's share of a file is split by its size in the bundler's stats. Only JavaScript is measured, not CSS.
- **Gzip sizes need the output files on disk**, from the same build as the bundle data. Without them, sizes are the bundler's own (see [Reading the report](#reading-the-report)). A `bundle-blame.json` written by `bundle-blame` 0.1.x has no file list: rebuild once.
- **Savings are estimates** from a fixed ratio per rule, not measured.
- **Import scanning is static and ES-module only.** CommonJS `require()` calls are not read. When a file cannot be parsed whole (JSX, TypeScript), only its import header is read, so dynamic `import()` calls in the body of such files are missed.
- **The MCP server reads the last build only.** It cannot build your app, so its answers are as fresh as your bundle data. In a project folder with a file named `mcp`, `bundle-blame mcp` still starts the server; pass that file as `./mcp` to get its report.
- **Only a few packages have rules** so far. More rules are welcome in `src/rules/rules.json`.

## License

[MIT](LICENSE) © [Ulvi Agazade](https://github.com/ulvi05)
