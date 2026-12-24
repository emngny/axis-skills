---
name: ax-code
description: Implement a READY plan or confirmed S brief with tests and verification. Use when user asks to execute a plan, build the feature, or start coding.
---

# Skill: ax-code (Strict Plan Execution)

## Locate AXIS
- Collect `.axis/context.md` matches: current folder, every ancestor to filesystem root, immediate child Git repos (`.git` file/dir); deduplicate.
- 1 match -> `<axis_root>`. Multiple -> ask exact path, mark nearest-to-current-folder `(Recommended)` (self, ancestors upward, children); wait.
  Question canceled or dismissed -> stop: no location selected, modify no files. Zero matches -> load `ax-init` via the `skill` tool and initialize.
- Read `<axis_root>/.axis/context.md` and `<axis_root>/.axis/GLOSSARY.md`.
- ADRs: use `## ADR Index` in `context.md` (1 line/ADR: path — title [keywords]); read matching ADRs in full (when relevance is uncertain, read it).
- Missing index -> generate it on this call in memory from `docs/adr/NNNN-*.md`. If index line count differs from file count -> refresh (add missing, drop stale) before selecting. Malformed/missing file -> fall back to reading all ADRs.
- In memory only here: only `ax-init` creates the section; `ax-grill` (when recording an ADR) and `ax-code` (when creating a planned ADR) append to it (creating if absent), never rewriting existing lines.
- `Work Dir:`: preserve value (absolute as-is, relative from `<axis_root>`, absent -> `<axis_root>/.axis/work`) as `<work_dir>`.
- Stored **Brief:**/**Plan:** links are filenames only inside `<work_dir>` root; date/topic and inside-`<work_dir>` checks unchanged.

## Objective
Implement the selected plan exactly as specified, including unit tests (unless waived per brief) and any planned ADR, with zero scope creep.

## Artifact Identity
- Resolve selected plan path only when explicitly selected for current job and inside resolved `<work_dir>`.
- Invalid explicit selection (missing/outside `<work_dir>`) -> stop, report; never candidate-listing fallback.
- Else enumerate dated candidates (`02-YYYY-MM-DD-<topic>-plan.md`, `02-YYYY-MM-DD-<topic>-<subtopic>-plan.md`).
- Offer when linked brief `**Status:** PLANNED`, one `**Plan:**` filename-only link to plan, and plan `**Status:** READY`; `IN_PROGRESS` only to resume explicitly; `READY_FOR_REVIEW`/`DONE` never.
- Also enumerate eligible `LOCKED` S briefs (`01-YYYY-MM-DD-<topic>-brief.md` in `<work_dir>` root, no `archive/`, `Size: S` or `S (approved exception)`, `## Implementation Steps`, zero `**Plan:**` lines)
  via `node <axis_root>/.axis/axis.mjs discover <work_dir>` (`READY_PLAN`, `BLOCKED_READY_PLAN`, `STALE_READY_PLAN`, `LOCKED_S_BRIEF`, `MARKERLESS_IN_PROGRESS`) in the same candidate pool as READY plans.
- `BLOCKED_READY_PLAN` (`prerequisites not DONE` / `broken Depends-On`) never enter the candidate pool or auto-select; print every BLOCKED_READY_PLAN line verbatim (one per line) before selection.
- Brief `LOCKED` or missing matching `**Plan:**` link -> stale; report, never offer.
- Preserve resolved absolute paths.
- Before any selection, list every IN_PROGRESS plan lacking **Implementation started from:** READY by exact resolved path (plain text, one per line).
- READY plans or eligible LOCKED S briefs also exist -> print listing first, then combined-pool selection proceeds; never silently skip markerless plans.
- Auto-select one candidate; multiple -> native question tool, every exact path, include `None—provide an exact path (Recommended)`; never choose by date or mix jobs.
- Blocked chain (only if no launchable candidate or explicitly selected blocked plan): BFS each visited plan's preamble `**Depends-On:**` in declared order (visited breaks cycles, any intermediate status); first discover `READY_PLAN` is sole candidate.
- Missing/cyclic/bad-link on walk or no launchable ancestor -> print BLOCKED lines; broken -> `/ax-resolve`, else stop. Explicit blocked selection: no listing fallback; `Stop here` always optional.
- Question canceled -> stop: no candidate selected, modify no files.
- Zero READY plans or eligible LOCKED S briefs + markerless `IN_PROGRESS` plan(s) -> list every exact path before resume handling below; never redirect past markerless `IN_PROGRESS` plan.
  - Ask: `Stop here (Recommended)`, `Reset to READY (no code written)`, `Return plan to DRAFT and run ax-resolve`.
  - Multiple markerless plans -> first ask which exact path (include `Stop here (Recommended)`), then ask the action above for the selected plan.
  - `Return plan to DRAFT and run ax-resolve` -> `node <axis_root>/.axis/axis.mjs set-status <selected plan path> DRAFT --clear-marker`, then load skill `ax-resolve` via the `skill` tool (no `- Deviation:` record; written code stays).
- Zero READY plans or eligible LOCKED S briefs + exactly one `IN_PROGRESS` plan with `**Implementation started from:** READY` -> ask: `Resume this plan (Recommended)`, `Reset to READY (no code written)`, `Stop here`.
- Two or more such plans -> list every matching exact path; native question tool which to resume (one option per exact path plus `None—stop here (Recommended)`); never auto-select.
- Do not change status unless user explicitly selects `Reset to READY (no code written)` or the recovery `Return plan to DRAFT and run ax-resolve` option.
- `IN_PROGRESS` plan with code already written -> never offer `Reset to READY`; resume it and use step 4 `Return plan to DRAFT and run ax-resolve` to exit.
- Markerless `IN_PROGRESS` plan with code already written -> recovery prompt above (`Return plan to DRAFT and run ax-resolve`); never resume (resume requires the marker).
- Zero READY plans or eligible LOCKED S briefs and no plan candidates -> dated brief candidates first; none -> `/ax-grill`; else `/ax-plan`.
- Explicit LOCKED S brief with Implementation Steps -> proceed without a plan; invalid/missing/outside-work-dir -> stop, report exact path; multiple -> question every exact path, never auto-select.
- Resolve plan brief from `**Brief:**`: filename-only inside `<work_dir>` root, exists inside `<work_dir>`, date and sibling topic (equal or `<brief-topic>-` prefix) match when both dated.
- Brief file not found -> stop, no listing fallback.
- Missing/invalid link, mismatch, or conflict with current-job selection -> stop execution; direct user to `/ax-resolve`; matched brief missing -> `/ax-grill`.
- Use selected plan and linked brief paths throughout; never substitute fixed legacy paths for dated artifacts; never rename/delete artifacts.

## Hard Gates
- Apply `Artifact Identity`, then check gates in order:
  - Matched brief missing -> stop, direct user to `/ax-grill`.
  - S brief selected (explicitly or auto-discovered eligible LOCKED S brief) -> proceed to S execution below.
  - No plan exists -> stop, direct user to `/ax-plan`.
  - A new implementation requires `**Status:** READY`.
  - An explicitly selected resume requires `**Status:** IN_PROGRESS` and `**Implementation started from:** READY`.
  - `DRAFT` plan -> `/ax-resolve`.
  - `IN_PROGRESS` plan without marker is never sent to `/ax-resolve` directly: use recovery prompt (`Stop here (Recommended)` / `Reset to READY (no code written)` / `Return plan to DRAFT and run ax-resolve`).
  - `READY_FOR_REVIEW` or `DONE` plans -> `/ax-review`.
- Start new implementation only when one AXIS location selected, brief+plan exist, plan `READY`.
- Resume only explicitly selected `IN_PROGRESS` plan with READY provenance marker.
- NEVER start a sub-plan whose `**Depends-On:**` prerequisite is not DONE; plan stays READY.
- NEVER add features, refactors, or architectural changes outside selected plan.
- NEVER mark done until unit tests written (unless the linked brief's ## Test Waiver has a reason other than exact `None`) and all verification commands pass.
- Work on current branch; never create a branch or commit during implementation.
- DELEGATE token-heavy read/search/verify tasks (verbose test/lint/build logs, call-site checks) to subagent if host supports it; returns failing names + root causes.
- ALWAYS ask user questions (incl. handoff) via host native question tool, multiple-choice, exactly one `(Recommended)`; plain text fallback only if no tool.
- Once per run before `axis.mjs`, run `node <sibling-path> sync --diff <axis_root>/.axis/axis.mjs <sibling-path>` (`../ax-init/axis.mjs`; skip silently if missing/unreadable; exit `0` = `MATCH`).
  - Exit `3` -> short summary + `Update axis.mjs (Recommended)`, `Show diff`, `Keep existing`; `Show diff` prints unified diff, re-asks `Update axis.mjs (Recommended)` / `Keep existing`.
    - Update -> write sibling verbatim (error -> stop, report path/error); keep/unanswered -> continue with local copy (no re-prompt).
- `axis.mjs` missing -> load `ax-init` via the `skill` tool to create it. Exit nonzero -> stop, report exact path/command/exit, edit nothing further.

## Workflow
1. **Gate Check:** Apply `Locate AXIS` + `Artifact Identity`. Read exact linked brief, selected plan paths, `<axis_root>/.axis/context.md`.
   - New implementation: run `node <axis_root>/.axis/axis.mjs check-deps <selected plan path>` (validates missing/unreadable siblings, cycles, and non-`DONE` prerequisites; exit `0` = `OK`).
   - Nonzero exit -> stop, report exact stderr output, edit nothing; plan stays `READY`; broken sibling -> `/ax-resolve`; non-DONE prerequisite -> blocked chain above.
   - All prerequisites DONE -> verify `**Status:** READY`, then run `node <axis_root>/.axis/axis.mjs set-status <selected plan path> IN_PROGRESS --marker-ready` before any implementation edit.
   - Before any implementation edit, run every Verification command; record as first bullet under plan `## Verification` (before `- **Commands:**`): `- Baseline: PASS <passed>/<total>` or `- Baseline: FAIL <test names>`.
     - If `## Verification` already has a non-placeholder `- Baseline: PASS|FAIL ...` recorded at current `HEAD` with no edits since, reuse it instead of re-running baseline.
     - In large repos, you may run a scoped/targeted baseline command (record the scope in `- Baseline:`); Step 3 final Verification still runs every command in `## Verification`.
   - Baseline FAIL -> record failing names; proceed; pass iff failures within baseline; fix new ones.
   - Explicitly selected resume: verify `**Status:** IN_PROGRESS` + marker, retain both. Never add the marker to an existing `IN_PROGRESS` plan.
   - Resume: map Atomic Steps to existing code, record unfinished steps, implement only those, run every `Verification` command; refuse `**Status:** READY_FOR_REVIEW` until all steps' code exists and commands pass.
   - Crashed `IN_PROGRESS`: `Reset to READY` -> `node <axis_root>/.axis/axis.mjs set-status <plan path> READY --clear-marker`; selection itself is the no-code declaration (no git check; never automatically; canceled/stop -> no edits).
   - S execution: follow brief Implementation Steps; Verification = brief Acceptance Criteria + context test commands.
   - S completion: all pass -> run `node <axis_root>/.axis/axis.mjs set-status <selected brief path> READY_FOR_REVIEW`.
   - S verification: S briefs run the baseline check and enforce the 3-attempt fix cap, reporting `Baseline:` and `Fix attempts: N/3` in chat output without editing the `LOCKED` S brief.
     - If the exact context test commands already passed in this chat with no edits since, reuse that result as `Baseline:` instead of re-running.
     - Post-pass fix-loop failure / stop before re-pass (brief was READY_FOR_REVIEW at edit start) -> brief is LOCKED; S re-entry only via completion after full pass.
   - S criteria exceeded mid-flight (brief without `(approved exception)`) -> stop, ask full-flow vs abort via question tool;
     on full-flow, before `/ax-plan`, rewrite brief Size (drop marker, write **Size:** M within M bounds 3-5 files / <=8 steps, else **Size:** L; keep **Status:** LOCKED), then load `/ax-plan` for same brief.
   - Brief carrying `**Size:** S (approved exception)` -> skip the S-boundary stop; execute as S regardless of file/step counts.
   - M criteria exceeded mid-flight (plan `**Size:** M` grows past 5 files or 8 steps) -> print a 1-line note and continue under `L` handoff; do not stop or ask.
2. **Execute Strictly:** Follow `Atomic Steps` in exact order. Reuse every helper in `Reuse & Patterns` and match all `Contracts & Error Behavior`.
3. **Verify:** Run every command in `Verification` (tests, lint, build); fix failures caused by your changes, re-run until green.
   - All verification commands pass -> run `node <axis_root>/.axis/axis.mjs set-status <selected plan path> READY_FOR_REVIEW` (never `DONE`; `DONE` set only by `/ax-review` after pass).
   - Fix loop maximum 3 attempts; attempt = one fix edit + one full Verification rerun; counter starts 0, increments after each failed full Verification, recorded in plan Verification as `- Fix attempts: N/3`.
   - Third failure -> stop, native question tool prompt `Fix loop exhausted after 3 attempts.`
     - Plan work options: `Stop here (Recommended)`, `Try one more fix`, `Return plan to DRAFT and run ax-resolve`.
     - `S` brief options: `Stop here (Recommended)`, `Try one more fix`.
   - `Return plan to DRAFT and run ax-resolve` -> run `node <axis_root>/.axis/axis.mjs set-status <selected plan path> DRAFT --clear-marker`, then load skill `ax-resolve` via the `skill` tool.
   - User choice of another attempt resets counter to 0, records `- Fix attempts: 0/3`.
4. **Blocker Escalation:** Codebase contradicts plan -> STOP, native question tool; never silently improvise.
   - Plan work options: `Stop here (Recommended)`, `Return plan to DRAFT and run ax-resolve`, `Continue despite contradiction`.
   - `S` brief options: `Stop here (Recommended)`, `Continue despite contradiction`.
   - `Return plan to DRAFT and run ax-resolve`:
     - Record `- Deviation: <contradiction + touched files>` in plan Verification.
     - Run `node <axis_root>/.axis/axis.mjs set-status <selected plan path> DRAFT --clear-marker`, then load skill `ax-resolve` via the `skill` tool.
     - Written code stays in tree (no revert); re-READY resume maps existing code to Atomic Steps.
   - `Continue despite contradiction` -> plan work records `- Deviation: <contradiction + touched files>` in plan Verification; `S` work reports the deviation in chat only (brief body unchanged); then continue.
5. **Report & Handoff:** Print concise summary of modified/created files + verification results.
   - For an `S` brief: native question tool: *"Implementation & tests complete. Continue with `ax-review` in this chat?"* (Options: `Continue with ax-review in this chat (Recommended)`, `Start fresh chat & run ax-review`, `Fix something first`, `Stop here`).
   - For a plan: native question tool: *"Implementation & tests complete. Start a fresh chat for `ax-review`?"* (Options: `Start fresh chat & run ax-review (Recommended)`, `Continue with ax-review in this chat`, `Fix something first`, `Stop here`).
   - Continue with ax-review in this chat -> load skill `ax-review` via `skill` tool, continue same chat; never ask user to re-run command.
   - Start fresh chat & run ax-review -> print handoff block (bare `/ax-review`, then selected reviewed plan path next line; for S work selected brief path), then end.
   - Fix something first -> for S work run `node <axis_root>/.axis/axis.mjs set-status <selected brief path> LOCKED` before any fix edit (brief loses review candidacy until verification passes again);
     for plan work run `node <axis_root>/.axis/axis.mjs set-status <selected plan path> IN_PROGRESS` (`**Implementation started from:** READY` marker from step 1 remains).
     At round start reset Fix attempts to 0/3 — plan work records `- Fix attempts: 0/3` in plan Verification, S work reports it in chat only; the 3-attempt cap applies per round.
   - Then apply fix, re-run step 3 verification; all pass -> plan work set `READY_FOR_REVIEW`, S work run `node <axis_root>/.axis/axis.mjs set-status <selected brief path> READY_FOR_REVIEW`, repeat handoff.
   - Loop may repeat any times, with the Fix attempts counter reset to 0/3 at each round start and the 3-attempt cap applied per round;
     full status reset + re-run; user stops before verification passes -> plan stays `IN_PROGRESS`, S brief is `LOCKED` (set at fix-first choice or on failure; never READY_FOR_REVIEW with unverified edits).
   - Stop here -> end.
