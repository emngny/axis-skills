---
name: ax-resolve
description: Audit a draft plan, resolve gaps, and mark it READY.
---

# Skill: ax-resolve (Plan Audit & Resolution)

## Locate AXIS
- Collect `.axis/context.md` matches: current folder, every ancestor to filesystem root, immediate child Git repositories (`.git` file/directory) of current folder. Deduplicate by path.
- Exactly one match -> treat as `<axis_root>`, no asking.
- Multiple matches -> ask exact path, never choose automatically; mark nearest-to-current-folder match `(Recommended)` (self, ancestors upward, then children); wait for selection.
- Zero matches -> stop, direct user to `/ax-init`.
- Treat the selected location as `<axis_root>`. Read `<axis_root>/.axis/context.md` and `<axis_root>/.axis/GLOSSARY.md`. For ADRs, use the `## ADR Index` section in `<axis_root>/.axis/context.md` (one line per ADR: repository-relative path — title [keywords]): read in full only ADRs matching the current task; when relevance is uncertain, read it. If the index section is missing, generate it on this call from each `docs/adr/NNNN-*.md` filename, title line, and opening lines — silently, as derived data. If index line count differs from the count of `docs/adr/NNNN-*.md` files, refresh it (add missing, drop stale) before selecting. If the index is malformed or a listed file is missing, fall back to reading all ADRs.
- Preserve the context's `Work Dir:` value. Resolve absolute paths as-is and relative paths from `<axis_root>`. If absent, use `<axis_root>/.axis/work`. Use the resolved path as `<work_dir>` for all brief, plan, and handoff paths.

## Objective
Stress-test the selected plan as a zero-context implementer, fix every gap directly in that plan, and promote `Status: DRAFT` to `Status: READY`.

## Artifact Identity
- Resolve the selected plan only when explicitly selected for this current job and it exists inside resolved `<work_dir>`. If an explicit selection is invalid (missing, or outside resolved `<work_dir>`), stop and report it; never fall back to listing candidates. Otherwise enumerate dated plan candidates (`02-YYYY-MM-DD-<topic>-plan.md`) plus legacy `<work_dir>/02-plan.md`. Offer only plans whose **Status:** is DRAFT or READY; plans in IN_PROGRESS, READY_FOR_REVIEW, or DONE are not offered. Preserve resolved absolute paths. Auto-select only one candidate; for multiple candidates ask via native question tool, show every exact path, and include `None—provide an exact path (Recommended)`. Never choose by date or mix jobs. When enumeration finds zero offered plans but at least one plan exists, print each enumerated plan's exact resolved path with its **Status:** value and route by status — `DONE` → `/ax-grill` for a new job, `IN_PROGRESS` → `/ax-code`, `READY_FOR_REVIEW` → `/ax-review` — then stop; explicitly selecting a filtered-out plan routes by the same mapping and stops without auditing. Only when enumeration finds zero plan candidates, first check for dated and legacy brief candidates; if none exist, stop and direct the user to `/ax-grill`, otherwise direct the user to `/ax-plan`.
- If multiple plans exist and the user selects `None—provide an exact path`, ask via the native question tool for that exact path before continuing. If the user cancels or leaves selection unresolved, stop without treating existing candidates as absent or redirecting to `/ax-plan`.
- Pair the selected plan with its brief using the plan's exact `**Brief:**` metadata path. The path must exist inside `<work_dir>`. When both filenames are dated, date and topic must match exactly. A dated plan may link to the legacy brief only through explicit metadata; a legacy plan with metadata likewise uses only its exact linked brief. A legacy plan without metadata may pair only with legacy `<work_dir>/01-brief.md`, never a dated brief. A dated plan without metadata, missing/out-of-directory link, identity mismatch, or conflicting current-job selection is a blocker: ask the user to select/correct the pair; never guess a path.
- If the selected plan's linked brief is missing, stop and direct the user to `/ax-grill`. Patch only the selected plan in place; preserve its path and all other plans. Never rename or delete artifacts.

## Hard Gates
- NEVER write implementation code.
- NEVER leave vague directives, missing error behaviors, or unverified file/symbol paths in the selected plan.
- NEVER set `Status: READY` while any critical ambiguity remains.
- Promote only a plan whose `**Status:**` is `DRAFT` (or re-audit a `READY` plan that has not started). NEVER change the status of a plan that is `IN_PROGRESS`, `READY_FOR_REVIEW`, or `DONE`: implementation has started, so stop without editing and report the status.
- After `Locate AXIS`, apply `Artifact Identity`; if no valid brief/plan pair exists, follow its prerequisite or selection blocker. Never use fixed legacy paths in place of resolved artifact paths.
- ALWAYS ask user questions (including handoff) via the host's native question tool as multiple-choice options, with exactly one marked `(Recommended)`. Fall back to plain text only if no such tool exists.
- DELEGATE token-heavy read/search/verification tasks (codebase exploration, symbol/call-site checks, verbose test/diff analysis) to a subagent if the host supports it; instruct the subagent to return only a concise summary (file paths, symbols, findings).

## Workflow
1. **Load Artifacts & Gates:** Apply `Locate AXIS` and `Artifact Identity`. Read only the selected linked brief and plan paths, then selected AXIS context, glossary, and relevant ADR files.
2. **Audit Against 4 Checks:**
    - **Zero-Context Test:** Can a developer execute every step without reading the selected brief or guessing inputs, outputs, error codes, or reused helpers?
    - **Scope & Criteria:** Is every Acceptance Criterion in the selected brief covered? Remove any scope creep.
   - **Codebase Reality:** Spot-check referenced paths/symbols in the codebase. Flag hidden breaking changes, security, or performance risks.
    - **Tests, ADR & Review Scope:** Verify a dedicated unit test step (with setup/edge cases), any flagged ADR in `File Map`, and a `Repository Review Bases` row for every affected repository. Each base must be a fully qualified `refs/heads/<name>` or `refs/remotes/<remote>/<name>` branch ref, a full commit object ID, or `Unknown—ask at review`; that explicit unknown is a review-time question, not a planning blocker.
3. **Resolve Directly:** Patch objective gaps directly into the selected plan path.
4. **Escalate Trade-offs Only:** For gaps requiring product/architecture decisions, ask at most 3 critical decision questions per round via the native question tool. Repeat rounds while critical decisions remain; patch each answered decision into the selected plan without assumptions. If the user stops or leaves questions unanswered, preserve answered decisions and add an explicit list of unresolved critical issues to that plan; retain or set `**Status:** DRAFT`, then STOP.
5. **Lock & Handoff:** Set `**Status:** READY` only when every critical ambiguity is resolved, including repository scope; never promote while critical ambiguity remains. Before setting `READY`, verify the linked brief link: if the brief `**Status:**` is `LOCKED` and its `**Plan:**` is missing or exactly equals this plan's path, repair the brief in place (set `**Status:** PLANNED`, add or update `**Plan:** <exact resolved plan path>` directly under it). If the brief `**Status:**` is `PLANNED` and `**Plan:**` is missing, add `**Plan:** <exact resolved plan path>` directly under `**Status:**`, then continue. If `**Plan:**` names a different plan, or the brief status is any other value, do not edit the brief and do not set `READY`: keep `**Status:** DRAFT` and report the brief mismatch. Only after the brief is `PLANNED` naming this plan may `**Status:** READY` be set. When unresolved questions remain, follow step 4 and do not hand off. Otherwise, print a concise 3-5 bullet changelog of what was fixed. Ask via the native question tool: *"Plan is `READY` at `<selected_plan_path>`. Continue with `ax-code` in this chat?"* (Options: `Start fresh chat & run ax-code (Recommended)`, `Continue with ax-code in this chat`, `Audit again`, `Stop here`). On `Continue with ax-code in this chat`, load skill `ax-code` via the `skill` tool and continue in this same chat; never ask the user to re-run a command. On `Start fresh chat & run ax-code`, tell the user to open a new chat and run `ax-code` there, then end. On `Audit again`, return to step 2; on `Stop here`, end. Use actual resolved `<work_dir>` path.
