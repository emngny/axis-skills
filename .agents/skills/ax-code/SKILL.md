---
name: ax-code
description: Implement a READY AXIS plan with its required tests and verification.
---

# Skill: ax-code (Strict Plan Execution)

## Locate AXIS
- Scan the workspace root and each immediate child Git repository (`.git` file or directory) for `.axis/context.md`.
- With zero matches, stop and direct the user to `/ax-init`. With multiple matches, ask which exact context path to use; never choose automatically. Mark the workspace-root match `(Recommended)` when present, otherwise the first listed path, and wait for the user's selection.
- Treat the selected location as `<axis_root>`. Read `<axis_root>/.axis/context.md`, `<axis_root>/.axis/GLOSSARY.md`, and `<axis_root>/docs/adr/`.
- Preserve the context's `Work Dir:` value. Resolve absolute paths as-is and relative paths from the workspace root. If absent, use `<axis_root>/.axis/work`. Use the resolved path as `<work_dir>` for all brief, plan, and handoff paths.

## Objective
Implement the selected plan exactly as specified, including unit tests and any planned ADR, with zero scope creep.

## Artifact Identity
- Resolve a selected plan path only when explicitly selected for this current job and it exists inside resolved `<work_dir>`. Otherwise enumerate dated plan candidates (`02-YYYY-MM-DD-<topic>-plan.md`) plus legacy `<work_dir>/02-plan.md`. A plan is offered only when its linked brief has `**Status:** PLANNED`, its `**Plan:**` is exactly equal to that plan's path, and the plan's own `**Status:**` is `READY` (an `IN_PROGRESS` plan is offered only when explicitly selected to resume; `READY_FOR_REVIEW` and `DONE` plans are never offered); a plan whose brief is still `LOCKED` or lacks the matching `**Plan:**` link is stale and is reported, not offered. Preserve resolved absolute paths. Auto-select only one candidate; for multiple candidates ask via native question tool, show every exact path, and include `None—provide an exact path (Recommended)`. Never choose by date or mix jobs. If the native artifact-selection question is canceled, stop: select no candidate, do not treat candidates as absent, and modify no files. If zero READY plan candidates exist and at least one `IN_PROGRESS` plan with `**Implementation started from:** READY` exists in `<work_dir>`, print in plain text: `Interrupted plan found: <exact resolved plan path>. Select it explicitly to resume.` Do not auto-select it and do not change any status. With no plan candidates, check for dated and legacy brief candidates first; if none exist, direct the user to `/ax-grill`, otherwise direct the user to `/ax-plan`.
- Resolve the plan's brief by exact `**Brief:**` metadata, requiring an existing path inside `<work_dir>` and matching date/topic when both artifacts are dated. Legacy plans without metadata may use only legacy `<work_dir>/01-brief.md`; never infer a dated brief. Missing/invalid link, mismatch, or conflict with current-job selection stops execution; direct user to `/ax-resolve`. If the matched brief is missing, direct user to `/ax-grill`.
- Use selected plan and linked brief paths throughout; never substitute fixed legacy paths for dated artifacts. Do not rename or delete artifacts.

## Hard Gates
- Apply `Artifact Identity`, then check gates in this order: if the matched brief is missing, stop and direct the user to `/ax-grill`; if no plan exists, stop and direct the user to `/ax-plan`. A new implementation requires `**Status:** READY`. An explicitly selected resume requires `**Status:** IN_PROGRESS` and `**Implementation started from:** READY`. A `DRAFT` plan goes to `/ax-resolve`. An `IN_PROGRESS` plan without that marker is never sent to `/ax-resolve`: stop and ask the user for manual recovery. `READY_FOR_REVIEW` or `DONE` plans go to `/ax-review`.
- Start a new implementation only when one AXIS location is selected, the brief and plan exist, and plan status is `READY`. Resume only an explicitly selected `IN_PROGRESS` plan carrying the READY provenance marker.
- NEVER add features, refactors, or architectural changes outside the selected plan.
- NEVER mark done until unit tests are written and all verification commands pass.
- DELEGATE token-heavy read/search/verification tasks (verbose test/lint/build logs, call-site checks) to a subagent if the host supports it; instruct the subagent to return only failing test names and root-cause summaries.
- ALWAYS ask user questions (including handoff) via the host's native question tool as multiple-choice options, with exactly one marked `(Recommended)`. Fall back to plain text only if no such tool exists.

## Workflow
1. **Gate Check:** Apply `Locate AXIS` and `Artifact Identity`. Read the exact linked brief and selected plan paths plus `<axis_root>/.axis/context.md`. For a new implementation, verify `**Status:** READY`, then in the same plan edit set `**Status:** IN_PROGRESS` and add `**Implementation started from:** READY` before any implementation edit. For an explicitly selected resume, verify `**Status:** IN_PROGRESS` and that marker; retain both while continuing. Never add the marker to an existing `IN_PROGRESS` plan. On an explicitly selected resume, first map each Atomic Step to existing code, record unfinished steps, implement only those, then run every `Verification` command; refuse `**Status:** READY_FOR_REVIEW` until every step's code exists and every command passes. A crashed `IN_PROGRESS` plan may return to `READY` only by manual user edit after the user confirms no implementation code was written; the user also removes the `**Implementation started from:** READY` line in that edit; this skill never performs that reset.
2. **Execute Strictly:** Follow `Atomic Steps` in exact order. Reuse every helper listed in `Reuse & Patterns` and match all `Contracts & Error Behavior`.
3. **Verify:** Run every command in `Verification` (tests, lint, build). Fix failures caused by your changes and re-run until green. When every verification command passes, set the plan's `**Status:**` line to `READY_FOR_REVIEW` (never `DONE`; `DONE` is set only by `/ax-review` after it passes).
4. **Blocker Escalation:** If the codebase contradicts the plan, STOP and ask via the native question tool instead of silently improvising.
5. **Report & Handoff:** Print a concise summary of modified/created files and verification results. Ask via the native question tool: *"Implementation & tests complete. Continue with `ax-review` in this chat?"* (Options: `Start fresh chat & run ax-review (Recommended)`, `Continue with ax-review in this chat`, `Fix something first`, `Stop here`). On `Continue with ax-review in this chat`, load skill `ax-review` via the `skill` tool and continue in this same chat; never ask the user to re-run a command. On `Start fresh chat & run ax-review`, tell the user to open a new chat and run `ax-review` there, then end. On `Fix something first`, return to fixing; on `Stop here`, end.
