# Changelog

## 0.1.0

First release.

- Shows the heaviest packages in a bundle, each with its size, its share and the shortest import chain from a page or entry.
- Reads webpack stats (including Next.js), esbuild metafiles and `bundle-why.json` from the Vite/Rollup plugin. The format is detected from the file content.
- `@ulvidev/bundle-why/next`: `withBundleWhy()` writes client stats on `ANALYZE=true next build --webpack`.
- `@ulvidev/bundle-why/plugin`: `bundleWhy()` for Vite and Rollup.
- Next.js preset: entries shown as routes, framework packages and loaders hidden.
- Fix suggestions (`💡`) with the file and line of the import and an estimated saving: rules for `moment`, `lodash`, `axios`, `date-fns` and `react-icons`, plus namespace imports and barrel files.
- When no bundle data is found, explains why: a Turbopack build, a missing `withBundleWhy()` or `bundleWhy()`, or a missing esbuild metafile. Under Turbopack, `withBundleWhy()` now leaves the config alone and warns instead of making the build fail.
- `--top`, `--all`, `--preset` and `--json` options, and a programmatic API.
