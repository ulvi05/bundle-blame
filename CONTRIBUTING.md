# Contributing to bundle-blame

Thanks for helping. Bug reports with real bundle data, new fix rules and new bundler support are the most useful contributions.

## Setup

You need Node.js 22.12 or later to develop (the test and build tools need it; users of the package need only 20.19).

```bash
git clone https://github.com/ulvi05/bundle-blame.git
cd bundle-blame
npm install
npm run build
node dist/cli.js --help
```

Inside this repo, run the CLI as `node dist/cli.js`: `npx bundle-blame` resolves to the local package, which does not link its own bin.

## Checks

A pull request needs all of these to pass; CI runs them too.

```bash
npm run typecheck
npm test            # unit tests
npm run test:e2e    # builds the demos in examples/ and runs the CLI on them (slow the first time)
```

## How the code is organised

[How it works](README.md#how-it-works) in the README has the overview. In short: an adapter per bundler turns its output into one shared graph (`src/core/graph.ts`); everything after that (gzip sizes, ranking, chains, fix suggestions, reports) works on that graph only. Adapters must not contain analysis logic.

## Add a fix rule

Rules live in [`src/rules/rules.json`](src/rules/rules.json):

```json
{
  "package": "moment",
  "kind": "replace",
  "alternative": "dayjs",
  "savingRatio": 0.8,
  "note": "dayjs has a similar API in about 2 KB. Locales must be imported explicitly."
}
```

- `kind`: `replace` (use another package) or `narrow-import` (keep the package, import only what you use).
- `savingRatio`: the share of the package's size the fix typically saves, from 0 to 1. It is shown as an estimate, so be conservative and say in the pull request where the number comes from.
- `note`: one sentence a user needs before making the change.

Add a test in `test/rules.test.ts` or `test/advice/` that shows the rule firing.

## Add a bundler

New bundler support needs three things:

1. an adapter in `src/adapters/` that converts the bundler's output into the shared graph, including the output files (`outputs`) so gzip sizes work;
2. a small demo in `examples/` that imports `lodash`, `moment` and something lazy, like the others;
3. an e2e test in `test/e2e/` that builds the demo and checks the report, including that lodash's gzip size is in `LODASH_GZIP_RANGE`.

Please open an issue first, so we can agree on the approach.

## Commits and pull requests

- One change per pull request; small commits.
- Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/): `feat:`, `fix:`, `docs:`, `chore:`, `ci:`, `refactor:`, `test:`.
- Code, comments, CLI output and docs are in English.
- Add a line to `CHANGELOG.md` under "Unreleased" for anything a user would notice.
