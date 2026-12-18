---
name: ax-plan
description: Turn an approved brief into a self-contained execution plan, splitting large jobs into sub-plans. Use when user asks to plan, spec, or break down approved work.
---

# Skill: ax-plan (Zero-Context Technical Spec)

## Locate AXIS
- Read and apply `_shared/locate.md` beside this skill's directory (`<skills-root>/_shared/locate.md`) for root selection, context/glossary reading, ADR selection, and `<work_dir>` resolution.
- Missing `_shared/locate.md` -> stop, report exact expected path, never substitute a remembered copy.

## Objective
Produce a 100% self-contained dated, topic-named plan under `<work_dir>` that a zero-context developer can execute without reading its selected brief or guessing any detail.

## Artifact Identity
- Brief selection:
  - Resolve a selected brief path only when explicitly selected for this current job and it exists inside resolved `<work_dir>`.
  - Explicit selection invalid (missing, or outside resolved `<work_dir>`) -> stop and report it; never fall back to listing candidates.
  - Otherwise enumerate dated brief candidates (`01-YYYY-MM-DD-<topic>-brief.md`), offering only briefs whose `**Status:**` is `LOCKED`.
  - `**Status:** PLANNED` brief already has a plan -> skipped unless explicitly selected.
  - `PLANNED` brief explicitly selected -> may gain missing sub-plans.
  - `DONE` brief is terminal -> never offered.
  - Preserve resolved absolute paths.
  - Auto-select only one candidate.
  - Multiple candidates -> ask with the native question tool and show every exact path, with `None—provide an exact path (Recommended)`; never choose by date or mix jobs.
  - Native artifact-selection question canceled -> stop: select no candidate, do not treat candidates as absent, and modify no files.
  - No LOCKED candidate -> stop:
    - Skipped `PLANNED` briefs exist -> list every `**Plan:**` path and direct the user to that plan's next workflow step (for example `/ax-resolve` when the plan is `DRAFT`) or to explicitly selecting the brief.
    - `PLANNED` brief without a `**Plan:**` line -> listed by its brief path with a note that no plan is linked, directing the user to explicitly select it in `/ax-plan`.
    - No briefs exist at all -> direct the user to `/ax-grill` only when no briefs exist at all.
- Plan destination:
  - For a dated brief, target the plan with the same exact date and topic: `<work_dir>/02-YYYY-MM-DD-<topic>-plan.md`.
  - Multiple matching existing plans -> ask the user to select.
  - No matching existing plan -> derive a new dated plan name from local current date and the brief title using lowercase ASCII kebab-case with Turkish characters transliterated, never dropped (`ç→c, ğ→g, ı→i, İ→i, ö→o, ş→s, ü→u`).
  - Sub-plan target: `<work_dir>/02-<brief-date>-<brief-topic>-<subtopic>-plan.md`.
  - Sibling topic rule: plan topic equals brief topic or starts with `<brief-topic>-`.
- Existing target and resume:
  - Before writing, check target existence.
  - Target exists -> ask via native question tool whether to resume that exact plan or start a distinct job through `/ax-grill`; recommend the distinct job.
  - Resume only the selected plan, preserving valid content.
  - Before resuming an existing plan that carries `**Brief:**` metadata, resolve its `**Brief:**` (filename-only) and the selected brief path to one identity.
    - Identity not found -> stop and edit neither artifact.
    - Identity mismatch -> stop and ask via the native question tool (continue with the plan's own linked brief (Recommended), start a distinct job through `/ax-grill`, or stop) and edit neither artifact on that path.
    - User chooses the plan's own linked brief -> that linked path becomes the selected brief path for the rest of the run (step 4 edits it).
  - Validate that linked path exists inside resolved `<work_dir>` before adopting it.
    - Validation failure -> stop and report it and edit nothing.
  - Never silently overwrite, replace another task, or rename existing files.
  - Exception: exact destination exists, its `**Brief:**` resolves to the selected brief identity, and the selected brief is `LOCKED` -> do not rewrite the plan.
    - Resume it only to repair the brief in step 4 (run `set-status` PLANNED on the brief and add or update `**Plan:**` lines).
  - The selected brief's `**Plan:**` (filename-only) resolves to a different plan — whether or not that plan file exists -> stop and ask via the native question tool with options adapted to existence:
    - Named plan exists -> mark `continue with the existing linked plan's next workflow step (Recommended)` (plus distinct job through `/ax-grill`, or stop).
    - Named plan does not exist -> mark `repair the link explicitly to the new plan (Recommended)` (plus distinct job through `/ax-grill`, or stop).
  - Never overwrite the link or create a second plan on this path without that answer.
  - The sole silent-repair case is the crash-repair exception above (brief `LOCKED`, exact destination(s) exist and resolve to the selected brief identity):
    - There, and only there, write only missing destination(s) and add or update `**Plan:**` lines without asking — never rewrite existing destinations.
  - A second or later plan for the same brief is allowed only as a named sub-plan (`02-<brief-date>-<brief-topic>-<subtopic>-plan.md`) created in an accepted split or by explicitly selecting the `PLANNED` brief to add missing sub-plans.
  - A `DONE` brief never gains plans.
- Brief metadata:
  - Every new plan must include `**Brief:** <selected brief filename>` metadata: filename only, resolved inside `<work_dir>` root; never substitute another brief.
  - Filename placeholders describe patterns and are never written literally.

## Hard Gates
- NEVER write full implementation code (only exact signatures, types, schemas, or API payloads).
- NEVER use vague directives ("handle appropriately", "update as needed", "follow best practices"). Specify exact behavior, edge cases, and error responses.
- NEVER add features or refactors outside selected brief scope.
- Apply `Artifact Identity` to select the brief and resolve plan destination before drafting. A missing brief requires `/ax-grill`; creating a new dated plan does not require an existing plan.
- Every step MUST name exact file paths, exact symbol names (functions/classes/methods), and exact existing utilities to reuse.
- Every plan MUST include a dedicated unit test file in `File Map` and an explicit step in `Atomic Steps` to write unit tests (unless explicitly waived in the selected brief).
- ALWAYS ask user questions (including handoff) via the host's native question tool as multiple-choice options, with exactly one marked `(Recommended)`. Fall back to plain text only if no such tool exists.
- DELEGATE token-heavy read/search/verification tasks (codebase exploration, symbol/call-site checks, verbose test/diff analysis) to a subagent if the host supports it; instruct the subagent to return only a concise summary (file paths, symbols, findings).
- Split `Change:` items into numbered sub-items (a)(b)(c) when compound.
- NEVER bury a branch outcome in a subordinate clause (`so`, `therefore`, `which means`). Write each outcome on its own line: `condition -> outcome`.
- NEVER delete a condition, exception, or negation to shorten a step. Split instead; each rule appears exactly once.
- NEVER write `**Context:**` over 2 sentences.

## Workflow
1. **Load Context & Gate:** Apply `Locate AXIS` and `Artifact Identity`.
   - Read the selected brief by its exact resolved path and selected AXIS context, glossary, and relevant ADR files.
2. **Verify Codebase:** Inspect target files and adjacent modules to confirm exact symbol names, imports, error-handling helpers, and test setup/mocking patterns.
3. **Design Self-Contained Spec:**
   - Eliminate every implicit assumption.
   - Define inputs, outputs, error states, reused helpers, and execution order.
   - Map every affected file to its Git repository and list each affected repository once under `Repository Review Bases`.
   - Repository scope unclear -> ask the user before drafting.
   - Record an established comparison branch as a fully qualified `refs/heads/<name>` or `refs/remotes/<remote>/<name>` ref, or a full commit object ID; write `Unknown—ask at review` when the base is unknown.
   - Do not invent a base or ask for an unknown base during planning.
   - Selected brief lists an `ADR Needed` marked `Note in brief only` -> include creating `<axis_root>/docs/adr/NNNN-<title>.md` in `File Map`.
   - Resolve `<NNNN>` at plan time as the highest existing `<axis_root>/docs/adr/NNNN-*.md` number + 1 (`0001` if none).
   - `ADR Needed` marked `Recorded: <path>` -> reference that file only; do not create it.
   - Plan introduces a domain term missing from `GLOSSARY.md` or a new ADR-level decision absent from the brief -> ask the user via the native question tool before drafting that step.
   - Split proposal: if the work is big and splittable into self-contained sub-issues, ask via the native question tool showing the proposed sub-plan filenames and Depends-On order, with options `Split as proposed (Recommended)`, `Single plan`, `Revise proposal`.
   - Rejected split proposal -> exactly one plan.
   - Accepted split writes every sub-plan file in this run (step 4).
4. **Write Plan:**
   - Check target existence and resolve any collision per `Artifact Identity`.
   - Branch on collision outcome:
     - (a) new plan -> save to the exact selected destination(s) using the template below (`Status: DRAFT`), including one file per accepted sub-plan and filename-only `**Brief:**` metadata in each.
     - (b) resume or crash-repair of an existing plan -> do NOT rewrite the plan file (preserve its valid content and any post-crash edits).
   - In both branches, edit the selected brief in place (its path equals the plan's `**Brief:**` per the resume guard above, this is a newly created plan):
     - Run `node <axis_root>/.axis/axis.mjs set-status <selected brief path> PLANNED` (unless already `PLANNED`) and add or update one `**Plan:** <plan filename>` line per sub-plan directly under it.
   - Script missing or exit nonzero -> stop, report exact path/command/exit, edit nothing further.
   - Write the plan file before editing the brief only in branch (a).
   - A crash between the two leaves a `LOCKED` brief that the exception in `Artifact Identity` repairs on re-run.
   - In branch (b) no plan write occurs, so no such crash window exists.
5. **Handoff:**
   - Ask via the native question tool: *"Draft plan ready at `<selected_plan_path>`. Continue with `ax-resolve` in this chat?"* (Options: `Continue with ax-resolve in this chat (Recommended)`, `Revise plan`, `Stop here`).
   - Continue option -> load skill `ax-resolve` via the `skill` tool and continue in this same chat; never ask the user to re-run a command.
   - `Revise plan` -> return to drafting.
   - `Stop here` -> end.
   - Use actual resolved `<work_dir>` paths.

## Output Template (`<selected_plan_path>`)
# Plan: <Title>
**Status:** DRAFT
**Brief:** <selected brief filename>
**Depends-On:** <prerequisite plan filename — one line per prerequisite; omit when none>
**Context:** <2 sentences: why this change exists and what is explicitly out of scope>

## Repository Review Bases
List every affected Git repository once. Use repository-root paths relative to the workspace root. Identify a known base as `Branch: refs/heads/<name>`, `Branch: refs/remotes/<remote>/<name>`, or `Commit: <full commit object ID>`; if unknown, write `Unknown—ask at review`.
| Repository | Planned changes | Review base |
| :--- | :--- | :--- |
| `<repo-path>` | <affected paths or summary> | <Branch: refs/heads/... / refs/remotes/... / Commit: full object ID / Unknown—ask at review> |

## Contracts & Error Behavior
- **Interfaces/Schemas:** <exact new/modified types, signatures, or API payloads>
- **Errors & Edge Cases:** <exact condition -> exact error type/code/fallback>

## Reuse & Patterns
- `path/to/existing/helper`: <exact utility or pattern to reuse instead of reinventing>

## File Map
| Action | Path | Responsibility |
| :--- | :--- | :--- |
| CREATE / MODIFY / DELETE | `path/to/file` | <concise change> |

## Atomic Steps (Strict Order)
1. **Write Unit Tests** (`path/to/test_file`)
   - **Setup/Mocks:** <exact test pattern/fixtures to follow>
   - **Cases:** <happy path, boundary cases, exact error assertions>
2. **<Step Name>** (`path/to/file`)
   - **Target:** <exact symbol/section>
   - **Change:** <split into (a)(b)(c) sub-items; one condition -> outcome per line; unambiguous logic, inputs, outputs, side effects>

## Verification
- Baseline: <PASS passed/total | FAIL test names>
- **Commands:** <exact test/lint/build command from `.axis/context.md`>
- **Done When:** <checklist mapped to Acceptance Criteria>
