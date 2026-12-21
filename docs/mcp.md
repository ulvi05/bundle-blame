# bundle-blame MCP server

`bundle-blame mcp` is a [Model Context Protocol](https://modelcontextprotocol.io) server. It gives AI agents the same answers the CLI prints, as JSON, so they can explain a bundle from real build data. For setup, see [MCP server in the README](../README.md#mcp-server).

## How it works

- **Transport:** stdio. Standard output carries only MCP messages; errors at startup go to standard error.
- **Read-only:** every tool reads the bundle data and your source files. None runs a build, installs anything or writes a file. For a Turbopack build, the tools run your project's `next analyze export`, which only reads the saved analysis. All tools are marked `readOnlyHint: true`.
- **Fresh on every call:** the bundle data is read again for each call, so a rebuild is picked up without restarting the server.
- **Project folder:** the folder the client starts the server in, or `--cwd <dir>`. The `input` parameter of each tool is relative to it.
- **Sizes:** every result starts with `bundler`, `sizeKind` and `sizeNote`. `sizeKind` is `gzip` (comparable across bundlers) when the output files are on disk; otherwise `sizeWarning` says why the sizes are the bundler's own (for Turbopack, `compressed`: its compressed size of each module) (see [Reading the report](../README.md#reading-the-report)). Each package also has `outputSize`, its size on disk.
- **Errors:** when the server cannot answer (no bundle data, a Turbopack build, an unknown package or page), the tool result has `isError: true` and a message that says what is missing and how to fix it, the same message the CLI prints.

## Tools

Every tool takes an optional `input`: the bundle data file, relative to the project folder. Without it, the server looks for the same files as the CLI.

### `get_report`

The heaviest packages, each with its size, share, import chain, the pages or entries that include it, and fix suggestions. Same data as `bundle-blame --json`.

| Parameter | Type | Description |
| --- | --- | --- |
| `top` | integer, 1–500 | how many packages (default 10) |
| `all` | boolean | include framework packages the preset hides |
| `preset` | `auto`, `none`, `next` | framework preset (default `auto`) |

### `explain_package`

Why one package is in the bundle: `rank`, `framework` (whether the preset hides it by default) and `package` with its size, chain, entries and suggestions. Works for every package in the bundle, not only the top 10. An unknown name returns similar names from the bundle.

| Parameter | Type | Description |
| --- | --- | --- |
| `name` | string | npm package name, e.g. `moment` or `@mui/material` |

### `get_entry`

The packages one page or entry pulls in, heaviest first. Package sizes are for the whole bundle: a package used by several pages is counted once, not per page. An unknown name returns the list of known pages or entries.

| Parameter | Type | Description |
| --- | --- | --- |
| `entry` | string | as the report shows it: `/dashboard`, `/ (layout)` for Next.js, an entry file or name for other bundlers |
| `all` | boolean | include framework packages the preset hides |

### `check_budget`

Whether the whole bundle is within a limit: `max`, `size`, `exceeded` and `overBy` (bytes). Same check as `bundle-blame --max`: a gzip limit, unless `sizeWarning` says otherwise.

| Parameter | Type | Description |
| --- | --- | --- |
| `max` | string | gzip limit: `300kb`, `1.5mb` or bytes; 1 KB = 1024 bytes |

## Example questions

- "Why is my bundle so big?" → `get_report`
- "Who pulls in moment, and how do I get rid of it?" → `explain_package` with `moment`
- "What makes the /dashboard page heavy?" → `get_entry` with `/dashboard`
- "Are we still under 300 KB?" → `check_budget` with `300kb`

## Limitations

- The server answers from the last build only; it cannot build your app.
- Only one project folder per server. Start another server for another project.
- `get_entry` does not split a shared package's size between pages.
