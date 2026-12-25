---
name: ax-code
description: Implement a READY plan or confirmed S brief with tests and verification. Use when user asks to execute a plan, build the feature, or start coding.
---

# Skill: ax-code (Strict Plan Execution)

## Locate AXIS
- Collect `.axis/context.md` matches: current folder, every ancestor to filesystem root, immediate child Git repos (`.git` file/dir); deduplicate.
- 1 match -> `<axis_root>`. Multiple -> ask exact path, mark nearest-to-current-folder `(Recommended)` (self, ancestors upward, children); wait.
- `<axis_root>` already resolved earlier in this chat and still present -> reuse it; do not re-ask.
  Question canceled or dismissed -> stop: no location selected, modify no files. Zero matches -> load `ax-init` via the `skill` tool and initialize.
- Preferences: read `## Preferences` in `.axis/context.md`; stored key applies unasked (announce); absent/unknown -> ask; remember-variant writes per ax-init.
- Read `<axis_root>/.axis/context.md` and `<axis_root>/.axis/GLOSSARY.md`.
- ADRs: use `## ADR Index` in `context.md` (1 line/ADR: path — title [keywords]); read matching ADRs in full (when relevance is uncertain, read it).
- Missing index -> generate it on this call in memory from `docs/adr/NNNN-*.md`. If index line count differs from file count -> refresh (add missing, drop stale) before selecting. Malformed/missing file -> fall back to reading all ADRs.
- In memory only here: only `ax-init` creates the section; `ax-grill` (when recording an ADR) and `ax-code` (when creating a planned ADR) append to it (creating if absent), never rewriting existing lines.
- `Work Dir:`: preserve value (absolute as-is, relative from `<axis_root>`, absent -> `<axis_root>/.axis/work`) as `<work_dir>`.
- Stored **Brief:**/**Plan:** links are filenames only inside `<work_dir>` root; date/topic and inside-`<work_dir>` checks unchanged.

## Objective
Implement the selected plan exactly as specified, including unit tests (unless waived) and any planned ADR, with zero scope creep.

## Artifact Identity
- Run `node <axis_root>/.axis/axis.mjs discover --json <work_dir>` once; nonzero exit -> stop, report exact command and stderr, never fall back to human lines.
- Explicit selection path missing or outside `<work_dir>` -> stop, report the path; never candidate-listing fallback (ADR-0006).
- Explicit selection by filename matches no record -> stop, report the name and `no matching entry`; no fallback offer.
- Explicit selection matches a record with `eligible:false` -> stop, report record `reason` verbatim; do not offer that entry.
- Candidate pool = records with kind `READY_PLAN` or `LOCKED_S_BRIEF` with `eligible:true`; present exact resolved paths. Exactly one `READY_PLAN` record -> auto-select it; multiple -> native question tool, every exact path, `None—provide an exact path (Recommended)`.
- Never auto-select a LOCKED S brief: even a single `LOCKED_S_BRIEF` record is presented for explicit selection (an explicitly selected LOCKED S brief with Implementation Steps -> proceed without a plan); cancel/dismiss -> stop, modify no files.
- `MARKERLESS_IN_PROGRESS` (`eligible:false`) -> never resume, recovery prompt only.
  - Before any selection, list every markerless `IN_PROGRESS` plan by exact resolved path (plain text, one per line).
  - Ask: `Stop here (Recommended)`, `Reset to READY (no code written)`, `Return plan to DRAFT and run ax-resolve`.
  - Multiple markerless plans -> first ask which exact path (include `Stop here (Recommended)`), then ask the action above for the selected plan.
  - `Return plan to DRAFT and run ax-resolve` -> `node <axis_root>/.axis/axis.mjs set-status <selected plan path> DRAFT --clear-marker`, then as step 4 (no `- Deviation:` record; written code stays).
  - Markerless `IN_PROGRESS` plan with code already written -> recovery prompt above; never resume.
- `IN_PROGRESS_S_BRIEF`/`IN_PROGRESS_BRIEF` (`eligible:false`) -> recovery prompt only; list exact resolved paths (plain text, 1/line) pre-selection.
  - S brief -> ask `Resume S brief (Recommended)`, `Reset brief to LOCKED (no code written)`, `Stop here`; Resume -> map Implementation Steps to existing code.
  - `IN_PROGRESS_BRIEF` -> ask `Reset brief to LOCKED (no code written) (Recommended)`, `Stop here` (no Resume).
  - Reset -> `set-status <brief path> LOCKED`; re-offers as `LOCKED_S_BRIEF`/`LOCKED_BRIEF` (`/ax-plan`); Stop/cancel -> no edits.
- `BLOCKED_READY_PLAN` (`eligible:false`) -> print record `reason` verbatim, never enters selection, route `/ax-resolve` or stop.
- `IN_PROGRESS_PLAN` (`eligible:true`) -> resume only when explicitly selected; `IN_PROGRESS` plan with code already written -> never offer `Reset to READY`; resume it and use step 4 `Return plan to DRAFT and run ax-resolve` to exit.
  - No `READY_PLAN` or `LOCKED_S_BRIEF` record + exactly one `IN_PROGRESS_PLAN` record -> ask: `Resume this plan (Recommended)`, `Reset to READY (no code written)`, `Stop here`.
  - Two or more `IN_PROGRESS_PLAN` records -> list every matching exact path; native question tool which to resume (one option per exact path plus `None—stop here (Recommended)`); never auto-select.
- Any other record -> stop, report its `reason` verbatim and follow record `next`; cancel/dismiss -> stop, modify no files.
- No records at all (empty `--json` array) -> dated brief candidates first; none -> `/ax-grill`; else `/ax-plan`; cancel/dismiss -> stop, modify no files.
- Brief file not found -> stop, no listing fallback.
- Resolve `**Brief:**` filename-only inside `<work_dir>` root; the resolved path must exist inside `<work_dir>`; both filenames dated -> date must match exactly and plan topic equals brief topic or starts with `<brief-topic>-` (sub-plan).
- Missing/out-of-directory link, identity mismatch, or conflict with current-job selection -> stop execution; direct user to `/ax-resolve`; matched brief missing -> `/ax-grill`.
- Use selected plan and linked brief paths throughout; never substitute fixed legacy paths for dated artifacts; never rename/delete artifacts.

## Hard Gates
- Apply `Artifact Identity`, then check gates in order:
  - S brief selected (explicitly by exact path, or via a LOCKED_S_BRIEF record) -> proceed to S execution below.
  - No plan exists -> stop, direct user to `/ax-plan`.
  - A new implementation requires `**Status:** READY`.
  - An explicitly selected resume requires `**Status:** IN_PROGRESS` and `**Implementation started from:** READY`.
  - `DRAFT` plan -> `/ax-resolve`.
  - `IN_PROGRESS` plan without marker is never sent to `/ax-resolve` directly: recovery prompt (`Stop here (Recommended)` / `Reset to READY (no code written)` / `Return plan to DRAFT and run ax-resolve`).
  - `READY_FOR_REVIEW` or `DONE` plans -> `/ax-review`.
- Start new implementation only when one AXIS location selected, brief+plan exist, plan `READY`.
- Resume only explicitly selected `IN_PROGRESS` plan with READY provenance marker.
- NEVER start a sub-plan whose `**Depends-On:**` prerequisite is not DONE; plan stays READY.
- NEVER add features, refactors, or architectural changes outside selected plan.
- NEVER mark done until unit tests written (unless the linked brief's ## Test Waiver has a reason other than exact `None`) and all verification commands pass.
- Work on current branch; never create a branch or commit during implementation.
- DELEGATE token-heavy read/search/verify tasks (verbose test/lint/build logs, call-site checks) to subagent if host supports it; returns failing names + root causes.
- ALWAYS ask user questions (incl. handoff) via host native question tool, multiple-choice, exactly one `(Recommended)` (except stored preferences); plain text fallback only if no tool.
- Once per chat before `axis.mjs`, run `node <sibling-path> sync --diff <axis_root>/.axis/axis.mjs <sibling-path>` (`../ax-init/axis.mjs`; skip silently if missing/unreadable; exit `0` = `MATCH`).
  - `axis-sync`: `update` -> sibling verbatim unasked (`Preference applied: axis-sync=update`; error -> stop, report path/error); `keep` -> local copy unasked.
    Exit `3` at `ask` -> `Update axis.mjs and remember (Recommended)`, `Update axis.mjs (once)`, `Keep existing and remember`, `Show diff`; `Show diff` prints unified diff,
    re-asks the same option list with `Keep existing (once)` replacing `Show diff`.
    Cap <4 -> drop remember variants (`Update axis.mjs (Recommended)`, `Show diff`, `Keep existing`; diff: `Update axis.mjs (Recommended)` / `Keep existing`); always/never writes.
    - Update -> write sibling verbatim; keep/unanswered -> local copy (no re-prompt). Remember saves `axis-sync=update|keep` (`Preference saved: <key>=<value>`); one-off writes nothing. Earlier chat decision -> reuse; pair changed -> re-ask.
- `axis.mjs` missing -> load `ax-init` via the `skill` tool to create it. Exit nonzero -> stop, report exact path/command/exit, edit nothing further.

## Workflow
1. **Gate Check:** Apply `Locate AXIS` + `Artifact Identity`. Read exact linked brief, selected plan paths, `<axis_root>/.axis/context.md`.
   - New implementation: run `node <axis_root>/.axis/axis.mjs check-deps <selected plan path>` (missing/cycle/non-DONE prereqs; exit `0` = `OK`).
   - Nonzero exit -> stop, report exact stderr output, edit nothing; plan stays `READY`; broken sibling -> `/ax-resolve`; non-DONE prerequisite -> blocked chain above.
   - All prerequisites DONE -> verify `**Status:** READY`, then run `node <axis_root>/.axis/axis.mjs set-status <selected plan path> IN_PROGRESS --marker-ready` before edits.
   - Baseline step: rewrite each `Unknown—ask at review` cell in `Repository Review Bases` to `Commit: <HEAD>` via `git -C <repo> rev-parse HEAD` (explicit `Branch:`/`Commit:` rows stay; failure -> leave `Unknown`, report in chat).
   - Before edits, run all Verification commands; record first bullet under plan `## Verification`: `- Baseline: PASS <passed>/<total>` or `- Baseline: FAIL <test names>`.
     - Existing non-placeholder `- Baseline: PASS|FAIL ...` at current `HEAD`, no edits since -> reuse it.
     - Large repos: scoped/targeted baseline ok (note scope in `- Baseline:`); final runs every command.
   - Baseline FAIL -> record names, proceed; pass iff failures stay within baseline; fix new ones.
   - Explicit resume: verify `**Status:** IN_PROGRESS` + marker, retain both; Never add the marker to an existing `IN_PROGRESS` plan.
   - Resume: map Atomic Steps to code, record leftovers, do only those, run every `Verification` command; refuse `READY_FOR_REVIEW` until done.
   - Crashed `IN_PROGRESS`: `Reset to READY` -> `node <axis_root>/.axis/axis.mjs set-status <plan path> READY --clear-marker`; selection itself is the no-code declaration (no git check; never auto; cancel -> no edits).
   - S execution: run `node <axis_root>/.axis/axis.mjs set-status <selected brief path> IN_PROGRESS` after selection before edits (failure -> stop, report exact command/exit, edit nothing); follow Implementation Steps; Verification = Acceptance Criteria + context test commands.
   - S completion: all pass -> run `node <axis_root>/.axis/axis.mjs set-status <selected brief path> READY_FOR_REVIEW`.
   - S verification: baseline + 3-attempt cap; report `Baseline:` and `Fix attempts: N/3` in chat output; `**Fix attempts:** N/3` under `**Size:**` in place (resume reads header).
     - Exact context test commands already passed in this chat, no edits since -> reuse that result as `Baseline:`.
     - Post-pass fix-loop failure/stop from READY_FOR_REVIEW -> IN_PROGRESS; re-enter via recovery prompt.
   - S criteria exceeded mid-flight (no `(approved exception)`) -> ask full-flow vs abort; both run `node <axis_root>/.axis/axis.mjs set-status <selected brief path> LOCKED` first.
     - Full-flow -> rewrite Size (drop marker; **Size:** M (<=5 files and <=8 steps), else **Size:** L; keep **Status:** LOCKED), add `**Partial code:** <comma-separated relative paths written so far>` under `**Fix attempts:**` (or `**Size:**`), then load `/ax-plan`.
     - Abort -> ask `Keep written code (Recommended)`, `Revert written code`; Keep -> end; Revert -> undo `**Partial code:**` session edits (tracked: `git checkout -- <path>`; created: remove file), end.
   - Brief carrying `**Size:** S (approved exception)` -> skip the S-boundary stop; execute as S regardless of file/step counts.
   - M criteria exceeded mid-flight (plan `**Size:** M` grows past (>5 files or >8 steps)) -> print a 1-line note and continue under `L` handoff; do not stop or ask.
2. **Execute Strictly:** Follow `Atomic Steps` in exact order. Reuse every helper in `Reuse & Patterns` and match all `Contracts & Error Behavior`.
3. **Verify:** Run every `Verification` command (tests, lint, build); fix failures from your changes, re-run until green.
   - All verification commands pass -> run `node <axis_root>/.axis/axis.mjs set-status <selected plan path> READY_FOR_REVIEW` (never `DONE`).
   - Fix loop maximum 3 attempts; per failed rerun (fix + rerun) record `- Fix attempts: N/3` (S: `**Fix attempts:**` in place)
   - Third failure -> stop, native question tool prompt `Fix loop exhausted after 3 attempts.`
     - Plan work options: `Stop here (Recommended)`, `Try one more fix`, `Return plan to DRAFT and run ax-resolve`.
     - `S` brief options: `Stop here (Recommended)`, `Try one more fix`.
   - `Return plan to DRAFT and run ax-resolve` -> see step 4.
   - Another attempt -> reset counter to 0/3 (S: header).
4. **Blocker Escalation:** Codebase contradicts plan -> STOP, native question tool; never silently improvise.
   - Plan work options: `Stop here (Recommended)`, `Return plan to DRAFT and run ax-resolve`, `Continue despite contradiction`.
   - `S` brief options: `Stop here (Recommended)`, `Continue despite contradiction`.
   - `Return plan to DRAFT and run ax-resolve`:
     - Record `- Deviation: <contradiction + touched files>` in plan Verification.
     - Run `node <axis_root>/.axis/axis.mjs set-status <selected plan path> DRAFT --clear-marker`, then load skill `ax-resolve` via the `skill` tool.
     - Written code stays in tree (no revert); re-READY resume maps existing code to Atomic Steps.
   - `Continue despite contradiction` -> plan records `- Deviation: <contradiction + touched files>` in Verification; `S` reports the deviation in chat only (brief body unchanged); continue.
5. **Report & Handoff:** Print concise summary of modified/created files + verification results.
   - `auto-continue=on` -> load `ax-review` via `skill` tool unasked (`Preference applied: auto-continue=on`).
   - At `ask`, add `Continue and remember auto-continue` (not Recommended) if cap allows (4->5), else always-wording saves `auto-continue=on`.
   - For an `S` brief: native question tool: *"Implementation & tests complete. Continue with `ax-review` in this chat?"* (Options: `Continue with ax-review in this chat (Recommended)`, `Start fresh chat & run ax-review`, `Fix something first`, `Stop here`).
   - For a plan: native question tool: *"Implementation & tests complete. Start a fresh chat for `ax-review`?"* (Options: `Start fresh chat & run ax-review (Recommended)`, `Continue with ax-review in this chat`, `Fix something first`, `Stop here`).
   - Continue -> load `ax-review` via `skill` tool same chat; never ask to re-run command.
   - Start fresh chat -> print handoff block (bare `/ax-review`, then selected reviewed plan path next line; for S work selected brief path), end.
   - Hosts without slash commands: print instead "open a new chat, load skill ax-review via the skill tool, then give the printed path" (explicit selection).
   - Fix something first -> S: `node <axis_root>/.axis/axis.mjs set-status <selected brief path> IN_PROGRESS` before fix edit (no review candidacy until re-pass);
     for plan work `set-status <selected plan path> IN_PROGRESS` (`**Implementation started from:** READY` marker from step 1 remains).
     Round start -> reset to 0/3 (plan: `- Fix attempts: 0/3`; S: header + chat); 3-attempt cap per round.
   - Apply fix, re-run step 3 verification; all pass -> plan `READY_FOR_REVIEW`, S `node <axis_root>/.axis/axis.mjs set-status <selected brief path> READY_FOR_REVIEW`, repeat handoff.
   - Loop repeatable, full status reset + re-run; stop before pass -> plan IN_PROGRESS, S brief stays IN_PROGRESS (never READY_FOR_REVIEW with unverified edits).
   - Stop here -> end.
