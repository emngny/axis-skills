---
name: ax-plan
description: Turn an approved brief into a self-contained execution plan, splitting large jobs into sub-plans. Use when user asks to plan, spec, or break down approved work.
---

# Skill: ax-plan (Zero-Context Technical Spec)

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
Produce a 100% self-contained dated, topic-named plan under `<work_dir>` a zero-context developer executes without reading its brief or guessing any detail.

## Artifact Identity
- Brief selection: run `node <axis_root>/.axis/axis.mjs discover --json <work_dir>` once; nonzero exit -> stop, report exact command and stderr, never fall back to human lines.
- Explicit selection path missing or outside `<work_dir>` -> stop, report it; never candidate-listing fallback (ADR-0006). Explicit filename matching no record -> stop, report name and `no matching entry`; record `eligible:false` -> report `reason` verbatim, never offer.
- An explicit `PLANNED` brief may gain missing sub-plans.
- Plannable briefs = `LOCKED_BRIEF` `eligible:true`; one -> auto-select, announce `Auto-selected only candidate: <exact path>`; multiple -> ask names only; cancel -> stop, modify no files.
- Zero `LOCKED_BRIEF` records -> if `PLANNED` briefs exist in `<work_dir>` root, list every `**Plan:**` path and direct user to that plan's next workflow step (e.g. `/ax-resolve` when `DRAFT`) or to explicitly selecting the brief.
  - `PLANNED` brief without `**Plan:**` line -> list by brief path, note no plan linked, direct user to explicitly select it in `/ax-plan`.
  - No briefs exist -> direct user to `/ax-grill` only then.
- Plan destination:
  - Dated brief -> plan with same date and topic: `<work_dir>/02-YYYY-MM-DD-<topic>-plan.md`.
  - Multiple matching existing plans -> ask user to select.
  - No matching existing plan -> derive new dated plan name from local current date and brief title, lowercase ASCII kebab-case, Turkish chars transliterated never dropped (`ç→c, ğ→g, ı→i, İ→i, ö→o, ş→s, ü→u`).
  - Sub-plan target: `<work_dir>/02-<brief-date>-<brief-topic>-<subtopic>-plan.md`.
  - Sibling topic rule: plan topic equals brief topic or starts with `<brief-topic>-`.
- Existing target and resume:
  - Before writing, check target existence in both `<work_dir>` root and `<work_dir>/archive/<target-filename>`; also check `<work_dir>/archive/<selected-brief-filename>`.
  - If an archive copy exists for the plan target or the linked brief -> treat it as DONE/terminal: do not offer resume; start a distinct job via `/ax-grill`.
  - Target exists -> native question tool: resume that exact plan or start distinct job via `/ax-grill`; recommend distinct job.
  - Resume only selected plan, preserving valid content.
  - Before resuming existing plan with `**Brief:**` metadata, resolve its `**Brief:**` (filename-only) and selected brief path to one identity.
    - Identity not found -> stop, edit neither artifact.
    - Identity mismatch -> stop, native question tool (continue with plan's own linked brief (Recommended), start distinct job via `/ax-grill`, or stop); edit neither artifact on that path.
    - User picks plan's own linked brief -> that path becomes selected brief path for rest of run (step 4 edits it).
  - Validate linked path exists inside resolved `<work_dir>` before adopting; failure -> stop, report, edit nothing.
  - Never silently overwrite, replace another task, or rename existing files.
  - Exception: exact destination exists, its `**Brief:**` resolves to selected brief identity, selected brief `LOCKED` -> do not rewrite the plan.
    - Resume only to repair brief in step 4 (`set-status` PLANNED on brief, add/update `**Plan:**` lines).
  - Selected brief's `**Plan:**` (filename-only) resolves to a different plan, whether or not that plan file exists -> stop, native question tool with options adapted to existence:
    - Named plan exists -> mark `continue with the existing linked plan's next workflow step (Recommended)` (plus distinct job via `/ax-grill`, or stop).
    - Named plan absent -> mark `repair the link explicitly to the new plan (Recommended)` (plus distinct job via `/ax-grill`, or stop).
  - Never overwrite the link or create a second plan on this path without that answer.
  - The sole silent-repair case is the crash-repair exception above (brief `LOCKED`, exact destination(s) exist and resolve to selected brief identity):
    - there, and only there, write only missing destination(s) and add/update `**Plan:**` lines without asking — never rewrite existing destinations.
  - A second or later plan for same brief is allowed only as named sub-plan (`02-<brief-date>-<brief-topic>-<subtopic>-plan.md`) created in an accepted split or by explicitly selecting the `PLANNED` brief to add missing sub-plans.
  - A `DONE` brief never gains plans.
- Brief metadata:
  - Every new plan must include `**Brief:** <selected brief filename>` metadata: filename only, resolved inside `<work_dir>` root; never substitute another brief.
  - Filename placeholders describe patterns and are never written literally.

## Hard Gates
- NEVER write full implementation code (only exact signatures, types, schemas, or API payloads).
- NEVER use vague directives ("handle appropriately", "update as needed", "follow best practices"). Specify exact behavior, edge cases, error responses.
- NEVER add features or refactors outside selected brief scope.
- Apply `Artifact Identity` to select brief and resolve plan destination before drafting. Missing brief requires `/ax-grill`; creating a new dated plan does not require an existing plan.
- Every step MUST name exact file paths, exact symbol names (functions/classes/methods), and exact existing utilities to reuse.
- Every plan MUST include a dedicated unit test file in `File Map` and explicit step in `Atomic Steps` to write unit tests (unless the selected brief's `## Test Waiver` section gives a reason other than the exact `None` (case-sensitive)).
  - Exception: for new files/interfaces whose types do not yet exist, you may place `Write Unit Tests` immediately after the creation step.
- ALWAYS ask user questions (including handoff) via host's native question tool as multiple-choice options, exactly one marked `(Recommended)`. Plain text fallback only if no such tool exists.
- DELEGATE token-heavy read/search/verification tasks (codebase exploration, symbol/call-site checks, verbose test/diff analysis) to subagent if host supports it; subagent returns only concise summary (file paths, symbols, findings).
- Split `Change:` items into numbered sub-items (a)(b)(c) when compound.
- NEVER bury a branch outcome in a subordinate clause (`so`, `therefore`, `which means`). Write each outcome on its own line: `condition -> outcome`.
- NEVER delete a condition, exception, or negation to shorten a step. Split instead; each rule appears exactly once.
- NEVER write `**Context:**` over 2 sentences.

## Workflow
1. **Load Context & Gate:** Apply `Locate AXIS` and `Artifact Identity`.
   - Read selected brief by exact resolved path and selected AXIS context, glossary, and relevant ADR files.
2. **Verify Codebase:** Inspect target files and adjacent modules to confirm exact symbol names, imports, error-handling helpers, and test setup/mocking patterns.
3. **Design Self-Contained Spec:**
   - Eliminate every implicit assumption.
   - Define inputs, outputs, error states, reused helpers, execution order.
   - Map every affected file to its Git repository and list each affected repository once under `Repository Review Bases`.
   - Repository scope unclear -> ask user before drafting.
   - Record an established comparison branch as fully qualified `refs/heads/<name>` or `refs/remotes/<remote>/<name>` ref, or full commit object ID; write `Unknown—ask at review` when base unknown.
   - Do not invent a base or ask for an unknown base during planning.
   - Selected brief lists `ADR Needed` marked `Note in brief only` -> include creating `<axis_root>/docs/adr/NNNN-<title>.md` in `File Map` and an `Atomic Steps` entry appending one index line (`path — title [keywords]`) to `## ADR Index` in `<axis_root>/.axis/context.md`.
   - Resolve `<NNNN>` at plan time as highest existing `<axis_root>/docs/adr/NNNN-*.md` number + 1 (`0001` if none).
   - `ADR Needed` marked `Recorded: <path>` -> reference that file only; do not create it.
   - Plan introduces a domain term missing from `GLOSSARY.md` or new ADR-level decision absent from brief -> ask user via native question tool before drafting that step.
   - Split proposal: if work is big and splittable into self-contained sub-issues, ask via native question tool showing proposed sub-plan filenames and Depends-On order, options `Split as proposed (Recommended)`, `Single plan`, `Revise proposal`.
   - Rejected split proposal -> exactly one plan.
   - Accepted split writes every sub-plan file in this run (step 4).
4. **Write Plan:**
   - While drafting, if an M brief's steps or files exceed M bounds (>5 files or >8 steps) -> print a 1-line note and write `**Size:** L` (full-flow handoff); do not stop or ask.
   - Check target existence and resolve any collision per `Artifact Identity`.
   - Branch on collision outcome:
     - (a) new plan -> save to exact destination(s) using template below (`Status: DRAFT`), one file per accepted sub-plan, filename-only `**Brief:**` metadata.
       - Copy `**Size:**` verbatim from the linked brief into the plan header; missing or unrecognized value -> write `**Size:** L`.
       - Linked brief `**Size:** S (approved exception)` -> strip the marker before the copy check: write `**Size:** M` when the brief's work is within M bounds (<=5 files and <=8 steps), otherwise `**Size:** L`; never copy the marker into a plan header.
     - (b) resume or crash-repair of existing plan -> do NOT rewrite the plan file (preserve valid content/edits).
       - Resumed plan without `**Size:**`, or with an unrecognized value -> treat as `**Size:** L` for every M check in this run; do not rewrite the resumed plan file.
   - In both branches, edit selected brief in place:
     - Once per chat before invoking `axis.mjs`, run `node <sibling-path> sync --diff <axis_root>/.axis/axis.mjs <sibling-path>` (`<sibling-path>` = `../ax-init/axis.mjs`; skip missing/unreadable; `0` = `MATCH`, no prompt/write)
     - `axis-sync`: `update` -> write sibling verbatim unasked (`Preference applied: axis-sync=update`; error -> stop, report path/error); `keep` -> local copy unasked.
       Exit `3` at `ask` -> `Update axis.mjs and remember (Recommended)`, `Update axis.mjs (once)`, `Keep existing and remember`, `Show diff`; `Show diff` prints unified diff,
       re-asks the same option list with `Keep existing (once)` replacing `Show diff`.
       Cap <4 -> drop remember variants (`Update axis.mjs (Recommended)`, `Show diff`, `Keep existing`; diff: `Update axis.mjs (Recommended)` / `Keep existing`); always/never writes.
       - Update -> write sibling verbatim; keep/unanswered -> local copy (no re-prompt). Remember saves `axis-sync=update|keep` (`Preference saved: <key>=<value>`); one-off writes nothing. Earlier chat decision -> reuse; pair changed -> re-ask.
     - Run `node <axis_root>/.axis/axis.mjs set-status <selected brief path> PLANNED` (unless already `PLANNED`) and add/update one `**Plan:** <plan filename>` line per sub-plan directly under the `**Size:**` line (existing `**Plan:**` lines stay put; new lines go alongside them).
   - Script missing -> load `ax-init` via the `skill` tool to create it. Exit nonzero -> stop, report exact path/command/exit, edit nothing further.
   - Write the plan file before editing the brief only in branch (a).
   - Crash between the two leaves a `LOCKED` brief the exception in `Artifact Identity` repairs on re-run.
   - In branch (b) no plan write occurs, so no such crash window exists.
5. **Handoff:**
   - If the plan `**Size:** M`, load `ax-resolve` via `skill` tool same chat without asking; never print handoff question for M work.
   - `auto-continue=on` -> load `ax-resolve` unasked (`Preference applied: auto-continue=on`).
   - At `ask`, add `Continue and remember auto-continue` (not Recommended) if host cap allows (3->4), else always-wording (`Preference saved: <key>=<value>`).
   - Otherwise, native question tool: *"Draft plan ready at `<selected_plan_path>`. Continue with `ax-resolve` in this chat?"* (Options: `Continue with ax-resolve in this chat (Recommended)`, `Revise plan`, `Stop here`).
   - Multiple sub-plans created (accepted split) -> list every created sub-plan path in `Depends-On` order, then ask with `<first_sub_plan_path>` (no unmet `**Depends-On:**` prerequisite) as target.
   - Continue -> load `ax-resolve` via `skill` tool same chat; never ask user to re-run a command.
   - `Revise plan` -> return to drafting.
   - `Stop here` -> end.

## Output Template (`<selected_plan_path>`)
# Plan: <Title>
**Status:** DRAFT
**Brief:** <selected brief filename>
**Size:** <value copied verbatim from the linked brief>
**Depends-On:** <prerequisite plan filename — one line per prerequisite; omit when none>
**Context:** <2 sentences: why this change exists and what is explicitly out of scope>

## Repository Review Bases
List every affected Git repository once. Use repository-root paths relative to workspace root. Identify a known base as `Branch: refs/heads/<name>`, `Branch: refs/remotes/<remote>/<name>`, or `Commit: <full commit object ID>`; if unknown, write `Unknown—ask at review`.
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
