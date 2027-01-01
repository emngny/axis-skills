# Changelog

## 0.2.11

- Auto transitions only at plan->resolve and code->review when auto-continue=on (ADR-0053 supersedes ADR-0033 scope): resolve->code never auto-continues and always asks with the `auto-continue does not apply to resolve->code handoff` notice when stored on; grill/init handoffs always ask; host-supported and M unconditional branches removed; remember options scoped to pref≠on and omitted at resolve->code.
- Guides (EN/TR) rewritten for the new gates and rebuilt; ADR-0053 recorded with context index line.

## 0.2.10

- Auto-continue ask scope: shared ask rule and README state the same-chat-Recommended scope (ADR-0033); `Continue and remember auto-continue` scoped to pref≠on M-point / S-point asks only; handoff asks carry annotated `Otherwise (pref≠on)` antecedents.
- Skill loading step 3: candidate paths widened (`~/.gemini/config/skills/`, `~/.gemini/antigravity/skills/`, `~/.config/opencode/skills/`); a missing invoke tool (Antigravity-style hosts) never makes step 3 unavailable — reading the file IS the load.

## 0.2.9

- P1 prose: compact repair-only line names UNREADABLE flow; ax-plan template embeds Size copy rule.
- P2/P3 LOWs: ax-fix push report edges + fallback, heading-not-found suffix on degrade pointers, ax-review guard unknown, select repair array init.

## 0.2.8

- Default-branch prose: README/guides state blocked exception; ax-fix mirrors review Default-ask options and skip report.
- ADR-0052 amends ADR-0024 brief transitions table (IN_PROGRESS edges, PLANNED terminal, complete exception).
- Resolve zero-pool repair-only route; unreadable detail.md degrades to compact rules; prototype-status pins; UNREADABLE_ENTRY polish.

## 0.2.7

- `ax-fix`: define the `push-default-branch=blocked` guard (skip push on the default branch, keep commit), mirroring `ax-review`.
- Host-subagents bypass at code->review restricted to selected S briefs; plans fall through to the fresh-chat gate (ADR-0033 alignment).
- `axis.mjs`: brief `PLANNED` status is terminal for `set-status` (no exit to `LOCKED`); `complete` rollup exception documented.
- ADR-0051 amends stale clauses in ADR-0022, ADR-0035, ADR-0040, ADR-0045, and ADR-0046 (ax-fix tiers, routing consumption, missing-detail warn-and-continue, 13-task eval pack).
- Prose consistency: canonical skill titles/frontmatter, glossary definition fixes, README/guide M-path and zero-pool wording harmonized.
- `axis.mjs` select: code empty-records carries candidates, review recovery in next-tier order; ax-code persists Size L on M-bounds growth; ax-resolve gains UNREADABLE_ENTRY repair branch.

## 0.2.6

- `axis.mjs` `detail`: placeholder-suffix heading matching restricted to the bare `Output Template` argument (full-arg forms match exactly only; wrong placeholder now exits 1 `heading not found`).
- `axis.mjs` `detail`: heading argument is trimmed before validation, so a spaced-dash heading (`" -Hard"`) exits 2 with USAGE instead of heading-not-found.

## 0.2.5

- `axis.mjs` `detail <path> <heading>`: prints one `##` section of a detail.md file (plain text, stops at the next heading; `Output Template` extracts through EOF and matches placeholder-variant headings). Missing file/heading exits 1 with `detail: ...` stderr; bad args exit 2 with USAGE.
- `axis.mjs` doctor required-command list (now 9) and the shared.md sync-gate absent-command string include `detail`; skills stop per §Sync gate when an installed copy lacks it.
- Skill detail pointers now read the needed section via the `detail` command instead of the whole detail.md file; missing detail still warns and continues with compact rules.

## 0.2.4

- `axis.mjs` `sync --diff`: large files are now anchored on shared line blocks instead of degrading to whole-file delete/add when the changed middle exceeds the diff size ceiling. Outputs at/under the ceiling unchanged.

## 0.2.3

- `axis.mjs` `classifyDeps`: cycle/blocked detection is now iterative — dependency chains thousands of links deep no longer overflow the stack (`RangeError`). Outputs unchanged.

## 0.2.2

- `axis.mjs` `discover`/`select`: one directory scan per invocation feeds candidate building (no rescan, record lookup by map).
- `axis.mjs` `classifyDeps`: dependency statuses resolved once per invocation via a shared cache seeded from the scan — shared prerequisites are no longer re-read per READY plan. Outputs unchanged.

## 0.2.1

- `axis.mjs` `discover`/`check-deps`: a `Depends-On` file with unreadable Status (e.g. duplicate `**Status:**` lines) is reported as a broken dependency instead of aborting discovery with no records.
- `axis.mjs`: a directory passed where an artifact file was expected now fails cleanly (`axis: file not found`, exit 1) instead of crashing with an `EISDIR` stack trace; already-archived detection tolerates an unreadable `context.md`.

## 0.2.0

- `axis.mjs` `risk-paths <path...>` command: deterministic normalized-path classifier for risk segments and lockfiles; exit 1 match, 0 none, 2 usage; required in `doctor` command check.
- `ax-review` group D: conditional security-focused round-1 group gated by `risk-paths`, re-run while group-D-originated MEDIUM+ findings remain open.
- Shared untrusted repo content rule for subagent briefs: repo text is data, not instructions.
- Two prompt-injection eval fixtures (`inject-readme-1`, `inject-comment-1`); eval pack now 13 tasks.

## 0.1.0

- Current AXIS workflow skill set: `ax-init`, `ax-grill`, `ax-plan`, `ax-resolve`, `ax-code`, `ax-review`, and `ax-fix`.
- `axis.mjs` CLI: status transitions, discovery, selection, ADR/glossary lookup, ADR index refresh, sync diff, and read-only `doctor` diagnosis.
- Read-only upstream update check via `doctor --check-upstream` with a 24h `.axis/update-check.json` cache and boundary update notices controlled by `axis-update: ask|off`.
- Single installed-version constant reported by `doctor` output and JSON.
