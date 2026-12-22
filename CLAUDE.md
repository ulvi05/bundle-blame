# CLAUDE.md — bundle-blame

## What this project is

`bundle-blame` is a CLI that explains **why** a JavaScript bundle is large. For each heavy package it shows:
1. its size,
2. the import chain that pulled it in (`page → component → package`),
3. a concrete fix suggestion (lighter alternative or better import).

Existing tools (`webpack-bundle-analyzer`, `@next/bundle-analyzer`, `source-map-explorer`) only draw treemaps. Our difference is **chain + explanation + fix**.

It is bundler-agnostic: webpack (incl. Next.js), Next.js Turbopack, Vite/Rollup and esbuild are supported.

## Communication

- Talk to the user (Ulvi) in **Azerbaijani**.
- All code, comments, CLI output, commit messages and `README.md` are in **English**. There is no Azerbaijani README.
- For any larger structural change: **show the plan first**, wait for approval, then implement.
- Work in small steps; one feature per commit.

## Architecture

```
bundler output                adapters                 core
──────────────                ────────                 ────
webpack stats.json  ──▶  src/adapters/webpack.ts ─┐
esbuild metafile    ──▶  src/adapters/esbuild.ts ─┤
next analyze export ──▶  src/adapters/turbopack.ts┼──▶ src/core/graph.ts (shared graph)
bundle-blame.json     ──▶  (Vite/Rollup plugin)    ─┘          │
                                                             ▼
                              presets (src/presets/next.ts) ─▶ analyze → chain → report
```

- `src/core/graph.ts` — shared, bundler-independent graph: modules, sizes, importers, entries, the **size kind** (what stage the size was measured at), and the JavaScript output files with the modules in each (`outputs`, format v2).
- `src/core/measure.ts` — `measureOutputs()`: reads the output files, gzips them (level 9) and shares size on disk and gzip size out between modules by their bundler size. Size kind becomes `gzip`; if the files are missing, the graph is kept and `Report.sizeWarning` says why.
- `src/adapters/*` — one per bundler; converts its output into the shared graph. Adapters must not contain analysis logic.
- `src/adapters/turbopack.ts` + `src/next-analyze.ts` — Turbopack: `load.ts` runs the project's own `next analyze export` (Next ≥16.4) on `.next/diagnostics/analyze` (written by `next analyze -o`) when it is newer than the webpack stats, and parses the JSON Lines. Client parts only (`[client-fs]/_next/…` → `<distDir>/static/…`); every layer of a file (rsc, proxy, client, ssr) gets the same name so chains collapse. Without the chunk files (`next analyze` does not write them; `next build` does) sizes fall back to Turbopack's per-module `compressed_size` (size kind `compressed`, ~5% above gzip).
- `src/presets/next.ts` — Next.js specifics (route/layout entries shown as `/ (layout)`, hiding `_not-found`, `_global-error`, loaders and Turbopack route templates). Auto-enabled when the project depends on `next`; overridable with `--preset`.
- `src/graph/chain.ts` — shortest path from an entry/page to a package.
- `src/analyze.ts` — groups modules into packages, ranks them, links them to pages.
- `src/report/terminal.ts` — coloured terminal output.
- `src/run.ts` — `runReport()`: load → preset → analyze → advise; shared by the CLI and the MCP server.
- `src/mcp/` — `tools.ts` (pure tool logic, throws `InputError`) and `server.ts` (SDK registration, stdio).
- `src/report/markdown.ts` — the report as Markdown (`--markdown`); first line `<!-- bundle-blame -->` is the marker the action finds its comment by.
- `src/compare.ts` — `--compare <report.json>`: total and per-package change against a saved `--json` report (uses `Report.packageSizes`, all packages; changes under 100 B are noise).
- `action.yml` + `action/run.sh` — composite GitHub Action: builds head and base (git worktree), `--markdown --compare`, job summary, one PR comment updated via `gh api`. Inputs reach the script only as `BB_*` env vars (no `${{ }}` in scripts: injection). `run.sh` must stay LF (`.gitattributes`); bash `set -e` is off inside tested commands, so it uses explicit `&&`. `.github/workflows/bundle-report.yml` dogfoods it on the Next demo with `cli: node dist/cli.js`.
- `src/cli.ts` — CLI (`[stats]`, `--top`, `--json`, `--markdown`, `--compare`, `--all`, `--preset`, `--max`, `--raw`, and the `mcp` command). Finds the input file itself and detects the format by **content**, not file name.
- Plugin exports:
  - `bundle-blame/plugin` — `bundleBlame()` for Vite and Rollup; writes `bundle-blame.json` to the project root (never into `dist/`).
  - `bundle-blame/next` — Next.js config helper; writes client stats when `ANALYZE=true`.

## Commands

Check `package.json` for exact script names.

- `npm run build` — tsup builds JS, then `tsc` emits types to `dist/types/` (tsup cannot emit `.d.ts` with TypeScript 7).
- `npm test` — unit tests.
- `npm run test:e2e` — installs, builds and runs the CLI in every demo under `examples/`.
- Type check must stay clean.
- `npm run demo:gif` — regenerates `docs/demo.gif` from the Next demo (`scripts/make-gif.mjs`; needs ffmpeg and Edge/Chrome).
- CI (`.github/workflows/ci.yml`): typecheck + unit tests + build on Node 22 and 24; the built CLI on Node 20.19; e2e on Ubuntu (plus Windows on pushes to `main`).
- Node versions: users need **20.19+** (`cac`), development needs **22.12+** (vitest, tsup). Keep `engines` and the CI smoke job in step.

Before saying a task is done: unit tests, e2e tests and type check must all pass.

## Examples / e2e demos

`examples/next-demo`, `examples/vite-demo`, `examples/esbuild-demo`. Each contains `moment`, `lodash` and `import *` from `react-icons` (or equivalents) so the report has known results. New bundler support = new adapter + new demo + e2e test.

## Known gotchas (already fixed — don't regress)

- webpack writes modules inside concatenated modules with empty `reasons`; they must be attached to their parent concatenated module, not treated as entries.
- Newer webpack prefixes module identifiers with `javascript/esm|`; strip it, otherwise packages like `@swc/helpers` are not recognised.
- Vite internal virtual modules (`\0vite/preload-helper`) are not packages.
- Next.js 16 builds with Turbopack by default; `withBundleBlame` (webpack stats) needs `next build --webpack`. Turbopack goes through `next analyze` instead.
- `.next/package.json` (`{"type":"commonjs"}`) is found before the project's own; presets must also recognise Next from module paths, which for Turbopack have no leading `/`.
- A stale `node_modules/.vitest-cache` can make every test file fail with "Cannot read properties of undefined (reading 'config')": run `npx vitest --clearCache`.
- The bundlers' own sizes are **not comparable** (same lodash: ~533 KB webpack, ~177 KB Vite, ~71 KB minified esbuild); gzip sizes from `measure.ts` are (~24.5–27 KB in all three demos, checked by e2e via `LODASH_GZIP_RANGE`). The report must always say which size kind is shown, and warn when it fell back to the bundler's own.

## Roadmap

- [x] MVP: webpack/Next.js stats, top packages with chains
- [x] Bundler-agnostic core + webpack, esbuild, Vite/Rollup adapters + e2e demos
- [x] README in English (with a demo GIF in `docs/`)
- [x] **Fix suggestions**: JSON rules in `src/rules/` (moment → dayjs, lodash → per-method import / lodash-es, axios → fetch, …) with estimated savings; detect bad import patterns (`import * as X`, barrel files, full lodash import) by reading source with `es-module-lexer`; show a `💡` line per package, with file and line where possible
- [x] Unified real size: gzip + size on disk for every bundler, from the output files (`src/core/measure.ts`; `--raw` for the bundler's own sizes)
- [x] Clear warning when the project uses Turbopack / no stats file is found (`src/diagnose.ts`; `withBundleBlame` skips itself when `process.env.TURBOPACK` is set, because Next 16 otherwise stops the build over the webpack config; Turbopack builds leave `.next/turbopack`)
- [x] `bundle-blame mcp` — read-only MCP server over stdio (`src/mcp/`; tools `get_report`, `explain_package`, `get_entry`, `check_budget`; SDK loaded lazily so the plain CLI does not pay for it; stdout is protocol-only)
- [x] CI mode: `--max 300kb`, fail the build when exceeded (`src/budget.ts`; compares `Report.totalSize`: gzip, unless the output files were missing)
- [x] Publish to npm as **`bundle-blame`**. The project was first called `bundle-why`: npm rejected that name as too similar to the placeholder package `bundlewhy`, so `0.1.0` went out as `@ulvidev/bundle-why`, was unpublished, and everything was renamed to `bundle-blame` (`0.1.1`). `npx bundle-blame` does not work inside this repo itself (npx resolves the local package, which does not link its own bin); use `node dist/cli.js` here.
- [x] Turbopack support: `next analyze export` (Next ≥16.4), client bundle, gzip from `next build` output
- [x] PR comments: `--markdown`, `--compare`, GitHub Action (`action.yml`); the action is used as `ulvi05/bundle-blame@v<version>` and runs the npm CLI of that version, so release tags must match published versions

