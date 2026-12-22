# 0016: Sync local axis.mjs with user approval

Status: Accepted

Context: `npx skills update` updates the installed skill files (including canonical `ax-init/axis.mjs`), but `ax-init` leaves any existing `<axis_root>/.axis/axis.mjs` untouched. When a newer skill expects flags or commands absent from the stale local copy, the workflow stops hard on script error with no upgrade path.

Decision: Keep the repository-local `<axis_root>/.axis/axis.mjs` (preserving ADR 0015). Before executing `axis.mjs` (and in `ax-init` step 6), compare the local file against the canonical `ax-init/axis.mjs` sibling using line-ending-normalized content comparison (`\r\n` -> `\n`); when they differ, ask for explicit approval with a short summary plus a `Show diff` option before overwriting the local file verbatim. If the user declines, leave the local file untouched and continue attempting execution with the existing copy, stopping only if the command actually fails.

Consequences:
- Users who run `npx skills update` get a safe, opt-in upgrade path for `.axis/axis.mjs` without needing to re-run `/ax-init`.
- Normalized comparison avoids false drift prompts on Windows when `core.autocrlf` differs between the installed skill and the repository checkout.
- Any local customizations in `.axis/axis.mjs` are never overwritten silently; users can inspect the full diff before approving.
