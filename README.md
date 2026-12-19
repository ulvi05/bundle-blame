# bundle-blame

**Why is your bundle so big?** `bundle-blame` finds the heaviest packages in your bundle, shows the import chain that pulled each one in, and tells you how to fix it.

Works with **webpack, Next.js, Vite, Rollup and esbuild**.

![bundle-blame explaining a Next.js bundle: react-icons, lodash and moment, each with its import chain and a fix suggestion](https://raw.githubusercontent.com/ulvi05/bundle-blame/main/docs/demo.gif)

Treemap tools such as `webpack-bundle-analyzer` show *what* is big. `bundle-blame` explains *why* it is there and *what to do* about it:

- **Size**: how much each package adds, and its share of the bundle.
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

To try it without installing, skip step 1: `npx bundle-blame` downloads it on the fly.

`bundle-blame` finds the bundle data file by itself and detects its format from the content.

## Generate the bundle data

<details open>
<summary><b>Next.js</b></summary>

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

> Next 16 builds with Turbopack by default, and Turbopack does not produce webpack stats. That is why `--webpack` is needed. If you forget it, the build still succeeds, `withBundleBlame` prints a warning, and `bundle-blame` tells you how to rebuild.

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
| `[input]` | a webpack stats file, an esbuild metafile or `bundle-blame.json` |
| `--top <n>` | how many packages to show (default: 10) |
| `--preset <name>` | `auto` (default), `next` or `none` |
| `--all` | also show the framework packages hidden by the preset |
| `--json` | print the report as JSON |
| `--max <size>` | exit with code 1 when the bundle is larger than `size` (`300kb`, `1.5mb`, or bytes); see [CI](#ci) |

Without `[input]`, these files are tried in order: `.next/analyze/client-stats.json`, `bundle-blame.json`, `stats.json`, `dist/stats.json`, `build/stats.json`, `meta.json`, `metafile.json`, `dist/meta.json`, `dist/metafile.json`.

If none is found, `bundle-blame` looks at the project and says what is missing: a Turbopack build, `withBundleBlame()` in `next.config`, `bundleBlame()` in the Vite or Rollup config, or an esbuild metafile.

## CI

Fail the build when the bundle grows past a limit:

```bash
npx bundle-blame --max 300kb
```

The full report is printed as usual, followed by one line:

```
✖ Bundle size 306.6 KB is over the --max limit of 300.0 KB by 6.6 KB (rendered size, before minification and gzip)
```

The exit code is 1 when the bundle is over the limit and 0 when it is within it, so the CI step fails or passes with it. The limit is compared with the bundle size in the report header. That size depends on the bundler (see [Reading the report](#reading-the-report)): webpack stat sizes, for example, are measured before minification, so choose the limit from what `bundle-blame` reports for your project, not from the size your browser downloads. With `--json`, the result is in the `budget` field.

GitHub Actions, for a Next.js app:

```yaml
- run: npm ci
- run: npx next build --webpack
  env:
    ANALYZE: 'true'
- run: npx bundle-blame --max 300kb
```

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
- **Size** depends on the bundler, and the report always says which kind it shows. Sizes are not comparable across bundlers:

| Bundler | Size shown |
| --- | --- |
| webpack / Next.js | stat size: before minification and gzip |
| Vite / Rollup | rendered size: after tree-shaking, before minification |
| esbuild | bytes in the output files (minified, if you minify) |

**Presets.** When `package.json` depends on `next` (or Next modules appear in the graph), the `next` preset turns on by itself. It:

- shows entries as routes (`app/(admin)/dashboard/page` → `/dashboard`, `app/layout` → `/ (layout)`);
- hides Next's loader modules and its internal pages (`_not-found`, `_global-error`);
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

Every adapter produces the same `BundleGraph`: `modules` (`id`, `name`, `path`, `size`, `importers`, `entries`) and `entries`. The Vite plugin writes this format directly.

## How it works

```
webpack stats.json ─┐
esbuild metafile   ─┼─▶ adapters ─▶ BundleGraph ─▶ analyze ─▶ advise ─▶ terminal / JSON
bundle-blame.json    ─┘                 (presets)                  ▲
                                                                 │
                                                your source files (import scan)
```

```
src/
├── adapters/      webpack stats, esbuild metafile, bundle-blame.json → BundleGraph
├── core/          bundler-independent graph, chain search (BFS), package names
├── presets/       framework knowledge (next)
├── rules/         fix rules (rules.json) and their validation
├── scan/          finds the project's source files and reads their imports
├── advice/        turns rules and import patterns into suggestions
├── report/        terminal output
├── integrations/  bundle-blame/next (withBundleBlame), bundle-blame/plugin (Vite/Rollup)
├── load.ts        finds the input file and picks the adapter
├── analyze.ts     groups modules into packages, ranks them, builds chains
└── cli.ts
```

## Demos

`examples/` has a small project for each bundler: `next-demo`, `vite-demo` and `esbuild-demo`. All of them import the whole of `lodash` and `moment`. The Vite and esbuild demos also lazy-load `dayjs`, and the Next demo has a namespace import of `react-icons`.

```bash
npm run build
cd examples/vite-demo && npm install && npm run build && npm run why
```

## Development

```bash
npm install
npm test            # unit tests (vitest)
npm run test:e2e    # installs and builds the three demos, then runs the CLI on them
npm run typecheck
npm run build       # dist/ and dist/types/
```

## Limitations

- **Turbopack is not supported** yet: it does not produce a stats file. Use `next build --webpack`.
- **Sizes are not gzip sizes**, and they differ between bundlers (see [Reading the report](#reading-the-report)).
- **Savings are estimates** from a fixed ratio per rule, not measured.
- **Import scanning is static and ES-module only.** CommonJS `require()` calls are not read. When a file cannot be parsed whole (JSX, TypeScript), only its import header is read, so dynamic `import()` calls in the body of such files are missed.
- **Only a few packages have rules** so far. More rules are welcome in `src/rules/rules.json`.

## License

[MIT](LICENSE) © [Ulvi Agazade](https://github.com/ulvi05)
