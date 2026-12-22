# Changelog

## Unreleased

- **A GitHub Action for pull request comments** (`uses: ulvi05/bundle-blame@…`). It builds the pull request and the base branch and keeps one comment up to date: the size change, new, removed, grown and shrunk packages, the heaviest packages with their chains, and the fix suggestions. With `max`, the job fails over the limit. See the CI section of the README.
- `--markdown` prints the report as Markdown, for pull request comments and job summaries.
- `--compare <report>` shows the change against a report saved with `--json`, in the terminal, in Markdown and in JSON (`comparison`).
- The JSON report has `packageSizes`: the size of every package, not only the top ones.

## 0.2.0

Sizes you can compare across bundlers, Turbopack support, a CI limit and an MCP server for AI agents.

- **Gzip sizes for every bundler.** Sizes are now the gzip size of the JavaScript files the build wrote, shared out between packages, plus their size on disk. The same `lodash` reads about 25 KB in webpack, Vite, esbuild and Turbopack, where the bundlers' own sizes were 533 KB, 177 KB, 71 KB and 68 KB. The total is measured; per-package sizes are estimates. `--raw` shows the bundler's own sizes, and so does the report (with a `⚠` line) when the output files are not on disk.
- **Turbopack support** (Next.js 16.4 or later). After `next build` and `next analyze -o`, `bundle-blame` runs `next analyze export` itself and reports the client bundle with gzip sizes, routes and chains from server components through client components to packages. A saved export (JSON Lines) or the analysis folder can be passed as the input. Without the output files, sizes are Turbopack's own compressed size of each module (new size kind `compressed`). The Turbopack messages of `bundle-blame` and `withBundleBlame()` now point to `next analyze`.
- **`--max <size>` for CI:** prints whether the bundle is within the limit (`300kb`, `1.5mb` or bytes, compared with the gzip total) and exits with code 1 when it is over. With `--json`, the result is in the `budget` field.
- **`bundle-blame mcp`:** a read-only MCP server for AI agents, with the tools `get_report`, `explain_package`, `get_entry` and `check_budget`. See `docs/mcp.md`.
- `runReport()` in the library API: the whole pipeline the CLI runs, in one call.
- `bundle-blame.json` format version 2 lists the chunk files; version 1 files are still read, with the bundler's own sizes. `withBundleBlame()` adds `outputPath` to the stats.
- **Node.js 20.19 or later is required.** `package.json` said 18, but the CLI's argument parser (`cac`) already needed 20.19.

## 0.1.1

- **Renamed to `bundle-blame`.** `0.1.0` was published as `@ulvidev/bundle-why` and has been removed. Everything now uses the new name: the package and command `bundle-blame`, `bundle-blame/next` with `withBundleBlame()`, `bundle-blame/plugin` with `bundleBlame()`, and the `bundle-blame.json` data file.
- Fixed: running `bundle-blame` on bundle data from another folder printed long `../../` paths, and for webpack stats lost the fix suggestions entirely. Source paths are now resolved from the project the bundle data belongs to.

## 0.1.0

First release.

- Shows the heaviest packages in a bundle, each with its size, its share and the shortest import chain from a page or entry.
- Reads webpack stats (including Next.js), esbuild metafiles and `bundle-blame.json` from the Vite/Rollup plugin. The format is detected from the file content.
- `bundle-blame/next`: `withBundleBlame()` writes client stats on `ANALYZE=true next build --webpack`.
- `bundle-blame/plugin`: `bundleBlame()` for Vite and Rollup.
- Next.js preset: entries shown as routes, framework packages and loaders hidden.
- Fix suggestions (`💡`) with the file and line of the import and an estimated saving: rules for `moment`, `lodash`, `axios`, `date-fns` and `react-icons`, plus namespace imports and barrel files.
- When no bundle data is found, explains why: a Turbopack build, a missing `withBundleBlame()` or `bundleBlame()`, or a missing esbuild metafile. Under Turbopack, `withBundleBlame()` now leaves the config alone and warns instead of making the build fail.
- `--top`, `--all`, `--preset` and `--json` options, and a programmatic API.
