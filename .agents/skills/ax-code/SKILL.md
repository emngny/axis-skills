---
name: ax-code
description: Implement a READY plan or confirmed S brief with tests and verification. Use when user asks to execute a plan, build the feature, or start coding.
---

# Skill: ax-code (Strict Plan Execution)

## Locate AXIS
- Read and apply `_shared/locate.md` beside this skill's directory (`<skills-root>/_shared/locate.md`) for root selection, context/glossary reading, ADR selection, and `<work_dir>` resolution.
- Missing `_shared/locate.md` -> stop, report exact expected path, never substitute a remembered copy.

## Objective
Implement the selected plan exactly as specified, including unit tests and any planned ADR, with zero scope creep.

## Artifact Identity
- Resolve selected plan path only when explicitly selected for current job and inside resolved `<work_dir>`.
- Invalid explicit selection (missing/outside `<work_dir>`) -> stop, report; never fall back to candidate listing.
- Else enumerate dated candidates (`02-YYYY-MM-DD-<topic>-plan.md`, `02-YYYY-MM-DD-<topic>-<subtopic>-plan.md`).
- Offered only when linked brief `**Status:** PLANNED`, one `**Plan:**` line resolves filename-only to plan identity, and plan `**Status:** READY`; `IN_PROGRESS` offered only when explicitly selected to resume; `READY_FOR_REVIEW`/`DONE` never offered.
- Brief `LOCKED` or missing matching `**Plan:**` link -> stale; report, never offer.
- Preserve resolved absolute paths.
- Before any selection, list every IN_PROGRESS plan lacking **Implementation started from:** READY by exact resolved path (plain text, one per line).
- READY candidates also exist -> print this listing first, then READY selection proceeds under other rules below; never silently skip markerless plans.
- Auto-select one candidate; multiple -> native question tool, every exact path, include `None—provide an exact path (Recommended)`; never choose by date or mix jobs.
- Question canceled -> stop: no candidate selected, do not treat candidates absent, modify no files.
- Zero READY candidates + any `IN_PROGRESS` plan lacking `**Implementation started from:** READY` -> list every exact path, stop for manual recovery before any resume handling below; never redirect past markerless `IN_PROGRESS` plan.
- Zero READY candidates + exactly one `IN_PROGRESS` plan with `**Implementation started from:** READY` in `<work_dir>` -> print plain text: `Interrupted plan found: <exact resolved plan path>. Select it explicitly to resume.`
- Two or more such plans -> list every matching exact path; ask via native question tool which to resume (one option per exact path plus `None—stop here (Recommended)`); never auto-select.
- Do not change status in either case.
- No plan candidates -> check dated brief candidates first; none -> `/ax-grill`; else `/ax-plan`.
- S brief explicitly selected with `**Status:** LOCKED` and an Implementation Steps section -> proceed without a plan; invalid/missing/outside-work-dir selection -> stop, report exact path; multiple LOCKED S briefs -> question listing every exact path, never auto-select.
- Resolve plan brief from `**Brief:**` metadata: filename-only inside `<work_dir>` root; resolved path must exist inside `<work_dir>`, matching date and sibling topic (equal or `<brief-topic>-` prefix) when both dated.
- Brief file not found -> stop, no listing fallback.
- Missing/invalid link, mismatch, or conflict with current-job selection -> stop execution; direct user to `/ax-resolve`; matched brief missing -> `/ax-grill`.
- Use selected plan and linked brief paths throughout; never substitute fixed legacy paths for dated artifacts; never rename/delete artifacts.

## Hard Gates
- Apply `Artifact Identity`, then check gates in order:
  - Matched brief missing -> stop, direct user to `/ax-grill`.
  - S brief explicitly selected (gate phrase in Artifact Identity) -> proceed to S execution below.
  - No plan exists -> stop, direct user to `/ax-plan`.
  - A new implementation requires `**Status:** READY`.
  - An explicitly selected resume requires `**Status:** IN_PROGRESS` and `**Implementation started from:** READY`.
  - `DRAFT` plan -> `/ax-resolve`.
  - `IN_PROGRESS` plan without marker is never sent to `/ax-resolve`: stop, ask user manual recovery.
  - `READY_FOR_REVIEW` or `DONE` plans -> `/ax-review`.
- Start new implementation only when one AXIS location selected, brief+plan exist, plan `READY`.
- Resume only explicitly selected `IN_PROGRESS` plan with READY provenance marker.
- NEVER start a sub-plan whose `**Depends-On:**` prerequisite is not DONE; plan stays READY.
- NEVER add features, refactors, or architectural changes outside selected plan.
- NEVER mark done until unit tests written and all verification commands pass.
- Work on current branch; never create a branch or commit during implementation.
- DELEGATE token-heavy read/search/verify tasks (verbose test/lint/build logs, call-site checks) to subagent if host supports it; subagent returns only failing test names + root-cause summaries.
- ALWAYS ask user questions (incl. handoff) via host native question tool, multiple-choice, exactly one `(Recommended)`; plain text fallback only if no tool.
- Any `axis.mjs` script missing/exit nonzero -> stop, report exact path/command/exit, edit nothing further.

## Workflow
1. **Gate Check:** Apply `Locate AXIS` + `Artifact Identity`. Read exact linked brief, selected plan paths, `<axis_root>/.axis/context.md`.
   - New implementation: resolve every `**Depends-On:** <filename>` in plan header to sibling plan in `<work_dir>`.
   - Prerequisite `**Status:**` not `DONE` -> stop, report prerequisite filename/status, edit nothing; plan stays READY.
   - All prerequisites DONE -> verify `**Status:** READY`, then run `node <axis_root>/.axis/axis.mjs set-status <selected plan path> IN_PROGRESS --marker-ready` before any implementation edit.
   - Before any implementation edit, run every Verification command; record as first bullet under plan `## Verification` (before `- **Commands:**`): `- Baseline: PASS <passed>/<total>` or `- Baseline: FAIL <test names>`.
   - Baseline FAIL -> record failing names verbatim; proceed; final pass iff failures subset of baseline failures; fix any new failure.
   - Explicitly selected resume: verify `**Status:** IN_PROGRESS` + marker, retain both. Never add the marker to an existing `IN_PROGRESS` plan.
   - Resume: map each Atomic Step to existing code, record unfinished steps, implement only those, run every `Verification` command; refuse `**Status:** READY_FOR_REVIEW` until every step's code exists and all commands pass.
   - Crashed `IN_PROGRESS` plan returns to `READY` only by manual user edit after user confirms no implementation code written; user removes `**Implementation started from:** READY` line in that edit; this skill never performs reset.
   - S execution: follow brief Implementation Steps; Verification = brief Acceptance Criteria + context test commands.
   - S completion: brief stays LOCKED until ax-review; READY_FOR_REVIEW applies only to plans.
   - S criteria exceeded mid-flight -> stop, ask full-flow vs abort via question tool.
2. **Execute Strictly:** Follow `Atomic Steps` in exact order. Reuse every helper listed in `Reuse & Patterns` and match all `Contracts & Error Behavior`.
3. **Verify:** Run every command in `Verification` (tests, lint, build); fix failures caused by your changes, re-run until green.
   - All verification commands pass -> run `node <axis_root>/.axis/axis.mjs set-status <selected plan path> READY_FOR_REVIEW` (never `DONE`; `DONE` set only by `/ax-review` after pass).
   - Fix loop maximum 3 attempts; attempt = one fix edit + one full Verification rerun; counter starts 0, increments after each failed full Verification, recorded in plan Verification as `- Fix attempts: N/3`.
   - Third failure -> stop, ask via native question tool with prompt `Fix loop exhausted after 3 attempts.` and options `Stop here (Recommended)`, `Try one more fix`.
   - User choice of another attempt resets counter to 0, records `- Fix attempts: 0/3`.
4. **Blocker Escalation:** Codebase contradicts plan -> STOP, ask via native question tool; never silently improvise.
5. **Report & Handoff:** Print concise summary of modified/created files + verification results.
   - Ask via native question tool: *"Implementation & tests complete. Continue with `ax-review` in this chat?"* (Options: `Start fresh chat & run ax-review (Recommended)`, `Continue with ax-review in this chat`, `Fix something first`, `Stop here`).
   - Continue with ax-review in this chat -> load skill `ax-review` via `skill` tool, continue same chat; never ask user to re-run command.
   - Start fresh chat & run ax-review -> tell user open new chat and run `ax-review` there, then end.
   - Fix something first -> run `node <axis_root>/.axis/axis.mjs set-status <selected plan path> IN_PROGRESS` (`**Implementation started from:** READY` marker from step 1 remains).
   - Then apply fix, re-run every verification command from step 3; all pass -> set `READY_FOR_REVIEW`, repeat handoff question from start.
   - Loop may repeat any times with full status reset + re-run; user stops before verification passes -> plan stays `IN_PROGRESS`.
   - Stop here -> end.
