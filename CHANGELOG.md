# Changelog

## Unreleased

- `bundle-blame mcp`: a read-only MCP server for AI agents, with the tools `get_report`, `explain_package`, `get_entry` and `check_budget`. See `docs/mcp.md`.
- `runReport()` in the library API: the whole pipeline the CLI runs, in one call.
- `--max <size>` for CI: prints whether the bundle is within the limit (`300kb`, `1.5mb` or bytes) and exits with code 1 when it is over. With `--json`, the result is in the `budget` field.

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
