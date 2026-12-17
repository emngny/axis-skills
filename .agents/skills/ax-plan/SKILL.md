---
name: ax-plan
description: Turn an approved brief into a self-contained execution plan.
---

# Skill: ax-plan (Zero-Context Technical Spec)

## Locate AXIS
- Collect `.axis/context.md` matches: current folder, every ancestor to filesystem root, immediate child Git repositories (`.git` file/directory) of current folder. Deduplicate by path.
- Exactly one match -> treat as `<axis_root>`, no asking.
- Multiple matches -> ask exact path, never choose automatically; mark nearest-to-current-folder match `(Recommended)` (self, ancestors upward, then children); wait for selection.
- Zero matches -> stop, direct user to `/ax-init`.
- Treat the selected location as `<axis_root>`. Read `<axis_root>/.axis/context.md` and `<axis_root>/.axis/GLOSSARY.md`. For ADRs, use the `## ADR Index` section in `<axis_root>/.axis/context.md` (one line per ADR: repository-relative path — title [keywords]): read in full only ADRs matching the current task; when relevance is uncertain, read it. If the index section is missing, generate it on this call from each `docs/adr/NNNN-*.md` filename, title line, and opening lines — silently, as derived data. If index line count differs from the count of `docs/adr/NNNN-*.md` files, refresh it (add missing, drop stale) before selecting. If the index is malformed or a listed file is missing, fall back to reading all ADRs. Compute this index in memory for selection only; never write `.axis/context.md` here. Only `ax-init` creates the section, and only `ax-grill` appends to it when recording an ADR (creating the section if absent), never rewriting existing lines.
- Preserve the context's `Work Dir:` value. Resolve absolute paths as-is and relative paths from `<axis_root>`. If absent, use `<axis_root>/.axis/work`. Use the resolved path as `<work_dir>` for all brief, plan, and handoff paths.
- Stored **Brief:**/**Plan:** links are filenames only, resolved inside `<work_dir>` root. Legacy absolute links resolve by basename inside `<work_dir>` root. Multiple basename matches -> stop, never guess. Date/topic and inside-`<work_dir>` checks unchanged.

## Objective
Produce a 100% self-contained dated, topic-named plan under `<work_dir>` that a zero-context developer can execute without reading its selected brief or guessing any detail.

## Artifact Identity
- Resolve a selected brief path only when explicitly selected for this current job and it exists inside resolved `<work_dir>`. If an explicit selection is invalid (missing, or outside resolved `<work_dir>`), stop and report it; never fall back to listing candidates. Otherwise enumerate dated brief candidates (`01-YYYY-MM-DD-<topic>-brief.md`) plus legacy `<work_dir>/01-brief.md`, offering only briefs whose `**Status:**` is `LOCKED`; a brief with `**Status:** PLANNED` already has a plan and is skipped unless explicitly selected; a `PLANNED` brief explicitly selected may gain missing sub-plans; a `DONE` brief is terminal and never offered. Preserve resolved absolute paths. Auto-select only one candidate; for multiple candidates, ask with the native question tool and show every exact path, with `None—provide an exact path (Recommended)`; never choose by date or mix jobs. If the native artifact-selection question is canceled, stop: select no candidate, do not treat candidates as absent, and modify no files. With no LOCKED candidate, stop: if skipped `PLANNED` briefs exist, list every `**Plan:**` path and direct the user to that plan's next workflow step (for example `/ax-resolve` when the plan is `DRAFT`) or to explicitly selecting the brief; a `PLANNED` brief without a `**Plan:**` line is listed by its brief path with a note that no plan is linked, directing the user to explicitly select it in `/ax-plan`; direct the user to `/ax-grill` only when no briefs exist at all.
- For a dated brief, target the plan with the same exact date and topic: `<work_dir>/02-YYYY-MM-DD-<topic>-plan.md`. For a legacy brief, look for existing legacy `<work_dir>/02-plan.md` and dated plans whose `**Brief:**` metadata resolves to that brief (filename-only or legacy absolute by basename in `<work_dir>` root; multiple basename matches -> stop). If there are multiple matching existing plans, ask the user to select; if none exists, derive a new dated plan name from local current date and the brief title using lowercase ASCII kebab-case with Turkish characters transliterated, never dropped (`ç→c, ğ→g, ı→i, İ→i, ö→o, ş→s, ü→u`). Sub-plan target: `<work_dir>/02-<brief-date>-<brief-topic>-<subtopic>-plan.md`; sibling topic rule: plan topic equals brief topic or starts with `<brief-topic>-`.
- A legacy `<work_dir>/02-plan.md` without `**Brief:**` may be resumed only with legacy `<work_dir>/01-brief.md`. Resume it at its existing path without automatically adding metadata or migrating it; new dated plans created from a legacy brief still require exact `**Brief:**` metadata.
- Before writing, check target existence. If it exists, ask via native question tool whether to resume that exact plan or start a distinct job through `/ax-grill`; recommend the distinct job. Resume only the selected plan, preserving valid content. Before resuming an existing plan that carries `**Brief:**` metadata, resolve its `**Brief:**` (filename-only or legacy absolute by basename in `<work_dir>` root) and the selected brief path to one identity; multiple basename matches or basename not found -> stop and edit neither artifact; on identity mismatch stop and ask via the native question tool (continue with the plan's own linked brief (Recommended), start a distinct job through `/ax-grill`, or stop) and edit neither artifact on that path; if the user chooses the plan's own linked brief, that linked path becomes the selected brief path for the rest of the run (step 4 edits it). Validate that linked path exists inside resolved `<work_dir>` before adopting it; on failure stop and report it and edit nothing. Never silently overwrite, replace another task, or rename existing files. Exception: if the exact destination exists, its `**Brief:**` resolves to the selected brief identity, and the selected brief is `LOCKED`, do not rewrite the plan; resume it only to repair the brief in step 4 (set `**Status:**` to `PLANNED` and add or update `**Plan:**`). If the selected brief's `**Plan:**` (filename-only or legacy absolute by basename in `<work_dir>` root; multiple basename matches -> stop) resolves to a different plan — whether or not that plan file exists — stop and ask via the native question tool with options adapted to existence: when the named plan exists, mark `continue with the existing linked plan's next workflow step (Recommended)` (plus distinct job through `/ax-grill`, or stop); when it does not exist, mark `repair the link explicitly to the new plan (Recommended)` (plus distinct job through `/ax-grill`, or stop). Never overwrite the link or create a second plan on this path without that answer. The sole silent-repair case is the crash-repair exception above (brief `LOCKED`, exact destination(s) exist and resolve to the selected brief identity): there, and only there, write only missing destination(s) and add or update `**Plan:**` lines without asking — never rewrite existing destinations. A second or later plan for the same brief is allowed only as a named sub-plan (`02-<brief-date>-<brief-topic>-<subtopic>-plan.md`) created in an accepted split or by explicitly selecting the `PLANNED` brief to add missing sub-plans; a `DONE` brief never gains plans.
- Every new plan must include `**Brief:** <selected brief filename>` metadata: filename only, resolved inside `<work_dir>` root; never substitute another brief. Filename placeholders describe patterns and are never written literally.

## Hard Gates
- NEVER write full implementation code (only exact signatures, types, schemas, or API payloads).
- NEVER use vague directives ("handle appropriately", "update as needed", "follow best practices"). Specify exact behavior, edge cases, and error responses.
- NEVER add features or refactors outside selected brief scope.
- Apply `Artifact Identity` to select the brief and resolve plan destination before drafting. A missing brief requires `/ax-grill`; creating a new dated plan does not require an existing plan.
- Every step MUST name exact file paths, exact symbol names (functions/classes/methods), and exact existing utilities to reuse.
- Every plan MUST include a dedicated unit test file in `File Map` and an explicit step in `Atomic Steps` to write unit tests (unless explicitly waived in the selected brief).
- ALWAYS ask user questions (including handoff) via the host's native question tool as multiple-choice options, with exactly one marked `(Recommended)`. Fall back to plain text only if no such tool exists.
- DELEGATE token-heavy read/search/verification tasks (codebase exploration, symbol/call-site checks, verbose test/diff analysis) to a subagent if the host supports it; instruct the subagent to return only a concise summary (file paths, symbols, findings).
- NEVER write a `Change:` item over 25 words. Split into numbered sub-items (a)(b)(c), each <=25 words.
- NEVER bury a branch outcome in a subordinate clause (`so`, `therefore`, `which means`). Write each outcome on its own line: `condition -> outcome`.
- NEVER delete a condition, exception, or negation to shorten a step. Split instead; each rule appears exactly once.
- NEVER write `**Context:**` over 40 words total (still <=2 sentences). Quoted exact text inside backticks is exempt from word caps.

## Workflow
1. **Load Context & Gate:** Apply `Locate AXIS` and `Artifact Identity`. Read the selected brief by its exact resolved path and selected AXIS context, glossary, and relevant ADR files.
2. **Verify Codebase:** Inspect target files and adjacent modules to confirm exact symbol names, imports, error-handling helpers, and test setup/mocking patterns.
3. **Design Self-Contained Spec:** Eliminate every implicit assumption. Define inputs, outputs, error states, reused helpers, and execution order. Map every affected file to its Git repository and list each affected repository once under `Repository Review Bases`. If repository scope is unclear, ask the user before drafting. Record an established comparison branch as a fully qualified `refs/heads/<name>` or `refs/remotes/<remote>/<name>` ref, or a full commit object ID; write `Unknown—ask at review` when the base is unknown. Do not invent a base or ask for an unknown base during planning. If the selected brief lists an `ADR Needed` marked `Note in brief only`, include creating `<axis_root>/docs/adr/NNNN-<title>.md` in `File Map`. Resolve `<NNNN>` at plan time as the highest existing `<axis_root>/docs/adr/NNNN-*.md` number + 1 (`0001` if none). If it is marked `Recorded: <path>`, reference that file only; do not create it. If the plan introduces a domain term missing from `GLOSSARY.md` or a new ADR-level decision absent from the brief, ask the user via the native question tool before drafting that step. Split proposal: if the work is big and splittable into self-contained sub-issues, ask via the native question tool showing the proposed sub-plan filenames and Depends-On order, with options `Split as proposed (Recommended)`, `Single plan`, `Revise proposal`; a rejected proposal -> exactly one plan. An accepted split writes every sub-plan file in this run (step 4).
4. **Write Plan:** Check target existence and resolve any collision per `Artifact Identity`; branch on collision outcome: (a) new plan — save to the exact selected destination(s) using the template below (`Status: DRAFT`), including one file per accepted sub-plan and filename-only `**Brief:**` metadata in each; (b) resume or crash-repair of an existing plan — do NOT rewrite the plan file (preserve its valid content and any post-crash edits). In both branches, edit the selected brief in place (its path equals the plan's `**Brief:**` per the resume guard above, this is a newly created plan, or a legacy plan is resumed under the legacy pairing rule): set its `**Status:**` line to `PLANNED` (unless already `PLANNED`) and add or update one `**Plan:** <plan filename>` line per sub-plan directly under it. Write the plan file before editing the brief only in branch (a); a crash between the two leaves a `LOCKED` brief that the exception in `Artifact Identity` repairs on re-run. In branch (b) no plan write occurs, so no such crash window exists.
5. **Handoff:** Ask via the native question tool: *"Draft plan ready at `<selected_plan_path>`. Continue with `ax-resolve` in this chat?"* (Options: `Continue with ax-resolve in this chat (Recommended)`, `Revise plan`, `Stop here`). On the continue option, load skill `ax-resolve` via the `skill` tool and continue in this same chat; never ask the user to re-run a command. On `Revise plan`, return to drafting; on `Stop here`, end. Use actual resolved `<work_dir>` paths.

## Output Template (`<selected_plan_path>`)
# Plan: <Title>
**Status:** DRAFT
**Brief:** <selected brief filename>
**Depends-On:** <prerequisite plan filename — one line per prerequisite; omit when none>
**Context:** <2 sentences, <=40 words total: why this change exists and what is explicitly out of scope>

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
1. **<Step Name>** (`path/to/file`)
   - **Target:** <exact symbol/section>
   - **Change:** <split into (a)(b)(c) sub-items, each <=25 words; one condition -> outcome per line; unambiguous logic, inputs, outputs, side effects>
2. **Write Unit Tests** (`path/to/test_file`)
   - **Setup/Mocks:** <exact test pattern/fixtures to follow>
   - **Cases:** <happy path, boundary cases, exact error assertions>

## Verification
- **Commands:** <exact test/lint/build command from `.axis/context.md`>
- **Done When:** <checklist mapped to Acceptance Criteria>
