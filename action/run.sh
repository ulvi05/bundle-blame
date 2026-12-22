#!/usr/bin/env bash
# The bundle-blame GitHub Action (see action.yml): report the pull request's bundle,
# compare it with the base branch, and post the result as one pull request comment
# that is updated on every push. Inputs arrive as BB_* environment variables, never
# interpolated into this script, so their content cannot inject commands.
set -euo pipefail

work="${RUNNER_TEMP:-/tmp}/bundle-blame"
rm -rf "$work"
mkdir -p "$work"
workspace="${GITHUB_WORKSPACE:-$PWD}"
workdir="${BB_WORKDIR:-.}"

note() { echo "::notice title=bundle-blame::$*"; }
warn() { echo "::warning title=bundle-blame::$*"; }

# The CLI: the version that matches this action's own release, unless given.
if [[ -n "${BB_CLI:-}" ]]; then
  cli="$BB_CLI"
else
  version="$(node -p "require(process.argv[1]).version" "$GITHUB_ACTION_PATH/package.json")"
  cli="npx --yes bundle-blame@$version"
fi

report_args=()
[[ -n "${BB_INPUT:-}" ]] && report_args+=("$BB_INPUT")
report_args+=(--top "${BB_TOP:-10}")

# Builds the project in $1 and writes its --json report to $2. Explicit && chains:
# set -e does not apply where the caller tests the result (the base build below).
build_and_report() {
  local root="$1" out="$2"
  echo "::group::bundle-blame: build ($root)"
  (cd "$root/$workdir" && bash -c "$BB_BUILD") || return
  echo "::endgroup::"
  (cd "$root/$workdir" && $cli "${report_args[@]}" --json >"$out") || return
}

# 1. The pull request (or whatever is checked out).
build_and_report "$workspace" "$work/head.json"

# 2. The base branch, in a worktree next to the checkout.
base=""
if [[ -n "${BB_BASE_REPORT:-}" ]]; then
  base="$BB_BASE_REPORT"
elif [[ "${BB_COMPARE:-true}" == "true" && -n "${BB_BASE_SHA:-}" ]]; then
  echo "::group::bundle-blame: install the base branch"
  if git -C "$workspace" fetch --no-tags --depth=1 origin "$BB_BASE_SHA" &&
    git -C "$workspace" worktree add --detach "$work/base" "$BB_BASE_SHA" &&
    (cd "$work/base" && bash -c "${BB_INSTALL:-npm ci}") &&
    echo "::endgroup::" &&
    build_and_report "$work/base" "$work/base.json"; then
    base="$work/base.json"
  else
    echo "::endgroup::"
    warn "Could not build the base branch ($BB_BASE_SHA), so the report is not compared with it."
  fi
  git -C "$workspace" worktree remove --force "$work/base" >/dev/null 2>&1 || true
fi

# 3. The comment: Markdown, compared with the base when there is one.
md_args=(--markdown)
[[ -n "$base" ]] && md_args+=(--compare "$base")
[[ -n "${BB_MAX:-}" ]] && md_args+=(--max "$BB_MAX")
status=0
(cd "$workspace/$workdir" && $cli "${report_args[@]}" "${md_args[@]}") >"$work/comment.md" || status=$?
if [[ $status -ne 0 && ! -s "$work/comment.md" ]]; then
  echo "::error title=bundle-blame::bundle-blame failed (exit code $status)."
  exit "$status"
fi

[[ -n "${GITHUB_STEP_SUMMARY:-}" ]] && cat "$work/comment.md" >>"$GITHUB_STEP_SUMMARY"

if [[ -n "${GITHUB_OUTPUT:-}" ]]; then
  node -e '
    const [head, base] = process.argv.slice(1).map((f) => (f ? require(f) : null));
    const out = [`size=${head.totalSize}`, `size-kind=${head.sizeKind}`];
    if (base) out.push(`delta=${head.totalSize - base.totalSize}`);
    console.log(out.join("\n"));
  ' "$work/head.json" "$base" >>"$GITHUB_OUTPUT"
  {
    echo "report=$work/head.json"
    echo "markdown=$work/comment.md"
    echo "exceeded=$([[ $status -ne 0 ]] && echo true || echo false)"
  } >>"$GITHUB_OUTPUT"
fi

# 4. One comment per pull request, found by the marker on its first line and updated.
if [[ "${BB_COMMENT:-true}" == "true" && -n "${BB_PR_NUMBER:-}" ]]; then
  api="repos/$GITHUB_REPOSITORY/issues"
  existing="$(gh api "$api/$BB_PR_NUMBER/comments" --paginate \
    --jq '.[] | select(.body | startswith("<!-- bundle-blame -->")) | .id' 2>/dev/null | head -n 1 || true)"
  posted=0
  if [[ -n "$existing" ]]; then
    gh api --method PATCH "$api/comments/$existing" -F "body=@$work/comment.md" >/dev/null && posted=1
  else
    gh api --method POST "$api/$BB_PR_NUMBER/comments" -F "body=@$work/comment.md" >/dev/null && posted=1
  fi
  if [[ $posted -eq 1 ]]; then
    note "Report posted on pull request #$BB_PR_NUMBER."
  else
    # Pull requests from forks get a read-only token: the job summary still has the report.
    warn "Could not comment on the pull request (a fork, or no 'pull-requests: write' permission). The report is in the job summary."
  fi
fi

if [[ $status -ne 0 ]]; then
  echo "::error title=bundle-blame::The bundle is over the --max limit of $BB_MAX."
  exit "$status"
fi
