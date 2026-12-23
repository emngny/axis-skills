---
name: ax-review
description: Review repository changes against their execution plan and brief criteria. Use when user asks to review, audit, or check changes before shipping.
---

# Skill: ax-review (Diff & Plan Audit)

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
Perform a high-signal code review of current changes against the selected plan and project constraints.

## Artifact Identity
- Resolve selected plan only when explicitly selected for this job and inside resolved `<work_dir>`.
- Invalid explicit selection (missing/outside `<work_dir>`) -> stop, report; never candidate-listing fallback.
- Else enumerate dated candidates (`02-YYYY-MM-DD-<topic>-plan.md`, `02-YYYY-MM-DD-<topic>-<subtopic>-plan.md`); offer only `**Status:** READY_FOR_REVIEW` (`READY`/`IN_PROGRESS`/`DONE` skipped unless explicitly selected).
- Also enumerate eligible `READY_FOR_REVIEW` S briefs (`01-YYYY-MM-DD-<topic>-brief.md` in `<work_dir>` root, `archive/` excluded, `**Status:** READY_FOR_REVIEW`, `**Size:** S` or `**Size:** S (approved exception)`, `## Implementation Steps`, zero `**Plan:**` lines)
  in the same candidate pool as READY_FOR_REVIEW plans.
- Deterministic helper: `node <axis_root>/.axis/axis.mjs discover <work_dir>` classifies `READY_FOR_REVIEW_PLAN` and `READY_FOR_REVIEW_S_BRIEF`.
- Preserve resolved absolute paths; auto-select one; never choose by date or mix jobs.
- Multiple candidates -> question tool, every exact path, include `None—provide an exact path (Recommended)`.
- Question canceled -> stop: no candidate, not absent, modify no files.
- Zero reviewable plans or eligible READY_FOR_REVIEW S briefs and nothing explicitly selected, but ≥1 plan -> print each exact resolved path + `**Status:**`; route `READY`/`IN_PROGRESS` → `/ax-code`, `DRAFT` → `/ax-resolve`, `DONE` → `/ax-grill` for new job; stop.
- Selecting non-reviewable plan -> same mapping, stop, no review, except an explicitly selected READY plan, which enters inspection mode below.
- Inspection mode (explicit READY plan only): audit the diff and linked brief as usual, but change no status, set no DONE, and run no archive or fix-loop step.
- Zero reviewable plans or eligible READY_FOR_REVIEW S briefs and zero plan candidates -> dated briefs first; none -> `/ax-grill`; else `/ax-plan`.
- Explicit READY_FOR_REVIEW S brief with Implementation Steps reviewable; explicit LOCKED S brief -> stop, route to `/ax-code`;
  explicit READY_FOR_REVIEW S brief missing ## Implementation Steps -> stop, report exact path and missing section, route to `/ax-grill` (no status change); invalid selection -> stop, report exact path.
- Selected plan path used for all scope/handoff; linked brief read in full for step 4 Acceptance Criteria audit (plan primary scope).
- Never rename/delete artifacts.

## Hard Gates
- NEVER comment on formatting, whitespace, lintable style.
- NEVER modify code during review unless user explicitly chooses handoff fixes.
- ALWAYS DELEGATE step 3 inspection — review itself, every change source in every affected repo — to subagent regardless of size; NEVER inspect inline as substitute, NEVER waive step 3.
- Exception: S-brief fix-loop re-reviews (Step 6) run inline by the main agent; the devil's-advocate record rules below apply unchanged.
- Subagent returns only concrete `file:line` findings + per-repo/source inspection record (result; failed check: exact command, exit status, error).
- Subagent gets brief path: audit every brief Acceptance Criterion; uncovered/failed AC -> HIGH.
- Follow-up read/search/verify tasks (call-site, test coverage) -> subagent.
- NEVER declare `PASSED` or set `DONE` without that record; no subagent or retry/fallback declined (`Stop here`) -> `REVIEW INCOMPLETE`.
  - Subagent error, timeout, or incomplete record -> retry once; still failing/incomplete -> ask `Fall back to inline adversarial audit (Recommended)`, `Stop here`. Inline fallback keeps the devil's-advocate rules below mandatory.
- Host without a subagent tool -> inspect inline yourself; inspection record mandatory; absent -> REVIEW INCOMPLETE.
  - Inline inspection is adversarial: before PASSED or DONE, the inspection record must contain a devil's-advocate section.
  - Count toward it only record lines with a file:line target and an outcome (finding or clear); a heading without referenced lines does not count.
  - At least 2 counted challenges, from at least 2 different categories: boundary value, error path, test gap, broken assumption, scope leak, fake-green test, missed change source.
  - Adversarial section missing or short -> REVIEW INCOMPLETE.
- ALWAYS ask user via host native question tool, multiple-choice, exactly one `(Recommended)`; plain text fallback only if no tool.
- After `Locate AXIS` apply `Artifact Identity`; no plan -> its prerequisite/selection blocker; never fixed legacy paths instead of resolved.
- Once per run before invoking `axis.mjs`, compare `<axis_root>/.axis/axis.mjs` against sibling `../ax-init/axis.mjs` after normalizing `\r\n` -> `\n` (skip silently if sibling missing/unreadable; match -> no prompt, no write).
  - Differ -> short summary + options `Update axis.mjs (Recommended)`, `Show diff`, `Keep existing`; `Show diff` prints unified diff and re-asks `Update axis.mjs (Recommended)` / `Keep existing`.
  - `Update axis.mjs` -> write sibling verbatim (write error -> stop, report exact path/error); `Keep existing`/unanswered -> leave untouched and continue using existing local copy (no re-prompt this run).
- `axis.mjs` missing -> load `ax-init` via the `skill` tool to create it. Exit nonzero -> stop, report exact path/command/exit, edit nothing further.

## Workflow
1. **Load Inputs & Scope:** Apply `Locate AXIS` + `Artifact Identity`.
   - Read linked brief in full for step 4 Acceptance Criteria audit; read only selected plan + context, glossary, ADRs.
   - Cross-check scope against `Repository Review Bases`; map planned paths to Git root.
   - S scope: File Map equivalent = target files in brief Implementation Steps; none -> REVIEW INCOMPLETE, confirm scope.
   - Repo missing, ambiguous path mapping, or no repo rows -> incomplete; ask user confirm scope.
2. **Choose and Verify Base Per Repository:**
   - Scope selection gate, per affected repository: compute in-scope dirty paths from the plan File Map via git diff --cached --name-only, git diff --name-only, git ls-files --others --exclude-standard, each scoped to File Map paths.
   | Condition | Action | Stored / Outcome |
   | :--- | :--- | :--- |
   | Dirty in-scope path | ask via native question tool: Full review (committed + working tree) (Recommended) / Review working-tree changes only (excludes committed changes). | Record the choice as review_scope for this run; re-runs from step 2 reuse it without asking. |
   | Scope question canceled | Stop | Scope question canceled -> stop, report REVIEW INCOMPLETE, never PASS. |
   | No dirty in-scope path | Skip scope prompt | Branch-base flow below unchanged. |
   | review_scope = working-tree | review_scope = working-tree: skip all base verification below (show-ref, cat-file, merge-base, committed comparison) | Inspect staged, unstaged, untracked per step 3; committed excluded (note in report); never REVIEW INCOMPLETE. |
   | review_scope = committed+working-tree: | Branch-base flow below (incl. ADR 0004 derivation) | Review `<merge-base>..HEAD` + working tree. |
   - General rules: run Git in affected repo (`git -C <repo>`); retain exit status/error; never pipe away status; branches only fully qualified `refs/heads/<name>` or `refs/remotes/<remote>/<name>`.
   - Failed required Git command -> repo incomplete (record repo/cmd/exit/error, never treat as empty, continue other repos); no Git command optional; optional only when explicitly labeled optional with expected result; never claim `PASSED` while incomplete.
   | Base Type | Required Checks | On Failure |
   | :--- | :--- | :--- |
   | `Branch:` ≠ `Unknown—ask at review` (skip derivation) | `git show-ref --verify --quiet <ref>` && `git cat-file -t <ref>` === `commit`; `git merge-base <ref> HEAD`; `git diff <merge-base> HEAD` | Reject tag/non-commit; ask exact ref; never infer target/invent history. |
   | `Unknown—ask at review` (absent) | Derive + offer default branch recommended: `git symbolic-ref -q refs/remotes/origin/HEAD` -> prefer `refs/heads/<branch>`, else `refs/remotes/origin/<branch>`, else `refs/heads/main`; verify as `Branch:` above | Ask exact default branch ref only if chain fails; never infer target/invent history. |
   | `Commit: <full-object-id>` | `git rev-parse --show-object-format` (`sha1`=40 / `sha256`=64 hex); `git cat-file -t <id>` === `commit`; `git diff <id> HEAD` | Reject abbreviations/malformed/non-commit; ask full commit ID; never infer target/invent history. |
   | Root-commit exception (`git rev-parse --verify --quiet HEAD^` nonzero + user explicitly selects) | Empty tree at runtime, never hardcoded (PS: `$null \| git hash-object -t tree --stdin`, cmd: `< NUL`, POSIX: `< /dev/null`); `cat-file -t` === `tree`; `git diff <empty-tree> HEAD` | Never use when parent exists. |
3. **Inspect Every Change Source Separately** in every affected repo, delegated to subagent per Hard Gates (never inline, except S-brief fix-loop re-reviews per the Hard Gates exception):
   - Committed: verified base-to-`HEAD` comparison above. Staged: `git diff --cached`. Unstaged tracked: `git diff`.
   - Untracked non-ignored: `git ls-files --others --exclude-standard`; read each listed file directly; entry directory/unreadable -> record repo/entry/error; repo incomplete; continue remaining entries/repos; entry not inspected; never stage/change Git state.
   - Every listed collection command required; nonzero exit = failed check, not empty source; record repo/cmd/exit/error; repo incomplete; continue other repos/sources; keep sources separate.
   - All sources no inspectable changes -> `REVIEW INCOMPLETE`, not `PASSED`; ask user confirm scope or comparison base.
   - User correction/retry -> rerun all previously failed required checks; success needs every prior failure succeed and every change source in every affected repo inspected.
   - `PASSED` only when scope, bases, checks, inspectable changes complete and no findings remain.
4. **Audit 6 Dimensions:**
   - **Plan Fidelity:** Missing steps, wrong error codes, or unauthorized scope creep.
   - **Brief Acceptance Criteria:** audit every brief Acceptance Criterion against changes; uncovered or failed AC -> HIGH finding.
   - **Correctness:** Logic bugs, race conditions, null/boundary failures.
   - **Security & Perf:** Injection, auth/data leaks, N+1 queries, unnecessary allocations.
   - **Tests & Naming:** Missing edge-case assertions in unit tests; terms violating `GLOSSARY.md`.
   - **ADR & Constraints:** Violations of `<axis_root>/.axis/context.md` or `<axis_root>/docs/adr/`. Also flag stale `context.md` facts (Stack & Versions, Directory Map, Test/Lint Commands) contradicted by changes as `LOW` `context.md drift`; never edit file.
5. **Report:**
   - Output only actionable findings by severity: `CRITICAL` bugs/security/data loss; `HIGH` plan deviation/broken edge cases/missing unit tests; `MEDIUM` performance/maintainability/glossary violation; `LOW` minor cleanup.
   - Omit empty tiers. Each finding: `- \`file:line\` — issue + 1-line fix`.
   - `PASSED: Ready to ship.` only when scope+bases complete, inspectable changes exist, no findings remain.
   - On PASSED with prior `**Status:** READY_FOR_REVIEW`, resolve brief via `**Brief:**` and read brief `**Status:**`/`**Plan:**` statuses before changing any status.
   - Archive ordering: run `node <axis_root>/.axis/axis.mjs archive --dry-run <selected plan path>` before status changes only when this `DONE` transition completes brief `DONE` rollup (collision -> stop, statuses unchanged).
   - Then run `node <axis_root>/.axis/axis.mjs set-status <reviewed plan path> DONE` only when prior `**Status:**` is `READY_FOR_REVIEW`.
   - After plan DONE, if every `**Plan:**` line resolves in `<work_dir>` to a plan with `**Status:** DONE`, run `node <axis_root>/.axis/axis.mjs set-status <linked brief path> DONE`, then run `node <axis_root>/.axis/axis.mjs archive <selected plan path>`.
   - `archive` verifies the DONE gates, refuses on any `archive/` collision, and moves the brief and every `**Plan:**`-listed plan.
   - Non-DONE sibling plan remains -> skip both `archive --dry-run` and `archive`; leave brief `PLANNED`.
   - Rollup only when prior plan status `READY_FOR_REVIEW`; LOW-only or waived-MEDIUM Finish DONE rolls up too.
   - Archived artifacts terminal: enumeration/selection covers `<work_dir>` root only, `archive/` excluded; never offer/select archived brief/plans.
   - S brief PASSED: prior brief `**Status:** READY_FOR_REVIEW` -> run `node <axis_root>/.axis/axis.mjs archive --dry-run <linked brief path>` first, then `set-status <linked brief path> DONE` (zero Plan lines case) and `archive <linked brief path>`.
   - Prior `DONE` -> unchanged, output `PASSED: status already DONE. Next step for new work: /ax-grill.` instead of `PASSED: Ready to ship.`
   - Other prior status (`READY`, `IN_PROGRESS`, `DRAFT`, missing, unrecognized) -> unchanged, output `PASSED: DONE not set — prior status is not READY_FOR_REVIEW.
     Next step: READY -> /ax-code to implement; IN_PROGRESS -> /ax-code resume; DRAFT -> /ax-resolve; missing/unrecognized -> report the exact status and direct to the artifact's owning skill.` instead.
   - Never set `DONE` on incomplete/failed review.
   - Review complete + only `LOW` + `Finish review`, or no `CRITICAL`/`HIGH` + `Finish review (waive MEDIUM)` -> `set-status` DONE on plan only if prior `READY_FOR_REVIEW`; else status unchanged; report keeps findings; `CRITICAL`/`HIGH` never DONE.
     - Under those same conditions (S exception to the else clause above), S brief prior `READY_FOR_REVIEW` (zero Plan lines case) -> run `node <axis_root>/.axis/axis.mjs archive --dry-run <linked brief path>` first, then `set-status <linked brief path> DONE`.
     - Then `archive <linked brief path>`; output `PASSED: Ready to ship.`
   - Scope/base incomplete -> `REVIEW INCOMPLETE` with missing info, never `PASSED`; ask via native question tool to confirm repo scope or exact base.
6. **Handoff:**
   - Inspection mode: skip this handoff entirely — report findings and stop; offer no fix options and run no status command.
   - Stale context facts flagged -> ask via native question tool with exact proposed context.md diff lines; options `Update context.md (Recommended)`, `Leave unchanged`; approved -> edit context.md (only never-edit exception), rejected -> untouched.
   - Complete review -> ask *"Review complete. Next step?"* with `Fix CRITICAL & HIGH issues`, `Fix all findings`, `Finish review` (or `Finish review (waive MEDIUM)` when no `CRITICAL`/`HIGH` and any `MEDIUM`).
   - Recommended: CRITICAL/HIGH -> first; else any MEDIUM -> second; else `Finish review`.
   - Fix start (plan, except pre-loop DONE): record pre-loop `**Status:**` + marker presence; run `node <axis_root>/.axis/axis.mjs set-status <reviewed plan path> IN_PROGRESS` (never add marker).
   - For pre-loop DONE: run no set-status command (plan stays DONE, no marker applies).
   - For an S brief: run `node <axis_root>/.axis/axis.mjs set-status <linked brief path> LOCKED` before fixes (if not already LOCKED; no marker).
   - Apply fixes; re-run every verification command. All `set-status` calls below use `node <axis_root>/.axis/axis.mjs`.
   | Work Kind | Pre-Loop Status | Pass Outcome | Fail Outcome |
   | :--- | :--- | :--- | :--- |
   | Plan | `READY_FOR_REVIEW` | `set-status READY_FOR_REVIEW` -> re-run review from step 2 reusing stored `review_scope` without re-asking the scope question | marker absent -> `set-status` recorded pre-loop value (if missing, leave `IN_PROGRESS`), report failure, no re-review for DONE decision |
   | Plan | `IN_PROGRESS` w/ marker | `set-status READY_FOR_REVIEW` -> re-run review from step 2 reusing stored `review_scope` without re-asking the scope question | marker present -> restore nothing: leave `IN_PROGRESS`, report failure, no re-review for DONE decision |
   | Plan | `READY` | `set-status READY`; report that `/ax-code` is still required; no DONE | marker absent -> `set-status` recorded pre-loop value (if missing, leave `IN_PROGRESS`), report failure, no re-review for DONE decision |
   | Plan | `DONE` | Pre-loop DONE -> set-status nothing; skip re-review; report restored status unchanged DONE | Plan stays DONE; report failure; no re-review for DONE decision |
   | Plan | Other | `set-status` recorded value (missing -> leave `IN_PROGRESS`); skip re-review | marker absent -> `set-status` recorded pre-loop value (if missing, leave `IN_PROGRESS`), report failure, no re-review for DONE decision |
   | S brief | `READY_FOR_REVIEW` | S brief verification passes -> run set-status <linked brief path> READY_FOR_REVIEW, then re-run review from step 2 inline by the main agent (no subagent; devil's-advocate record mandatory), reusing stored `review_scope` without re-asking the scope question | S brief verification fails -> brief is `LOCKED` (run `set-status <linked brief path> LOCKED` if not already), report failure, no re-review for DONE decision |
   - Post-loop: restored status not `READY_FOR_REVIEW` -> skip re-review; report fixes applied, verification result, not re-reviewed, restored status; findings remain -> ask handoff again, then STOP.
   | Choice | Gate | Action / Guard |
   | :--- | :--- | :--- |
   | `Finish review` or `Finish review (waive MEDIUM)` chosen + transitioned to `DONE` | Plan `READY_FOR_REVIEW` -> `DONE` or S brief `READY_FOR_REVIEW` -> `DONE` via the S PASSED branch or LOW-only Finish or waived-MEDIUM Finish | If committable in-scope changes exist, ask *"Plan is DONE. Commit changes?"* with `Commit (Recommended)`, `Commit & Push`, `Do nothing`. Else do not ask; end. |
   | `Finish review` / `Finish review (waive MEDIUM)` without `DONE` transition | Findings remain or prior not `READY_FOR_REVIEW` | do not ask; end. |
   | `Commit` | Per repo with non-empty in-scope list (skip empty; never `git commit --` without paths) | `git -C <repo> add -- <in-scope paths>` then `git -C <repo> commit -m "<message>" -- <in-scope paths>`, message drafted from plan title so pre-staged out-of-scope files not committed; out-of-scope dirty files untouched, listed in report. |
   | `Commit & Push` | Commit above, then `branch --show-current` + `remote get-url origin` | No `origin`/detached -> skip push, keep commit. Default-branch guard: `main`, `master`, or matches `origin/HEAD` -> ask `Keep local commit only (Recommended)`, `Push to <branch> anyway` (keep/unanswered -> skip push, keep commit, `push=skipped: default branch`). Else `git -C <repo> push origin <branch>`. |
   | `Do nothing` | Any | End without commit/push. |
   - In-scope paths per repo = union of `diff --cached --name-only`, `diff --name-only`, `ls-files --others --exclude-standard` filtered to File Map/reviewed paths (S brief: Implementation Steps).
   - Archived artifacts (plan, linked brief, listed sibling plans, or S brief) checked in `<axis_root>` repo: if `git -C <repo> ls-files --error-unmatch -- <old-path>` exits 0, include `<old-path>` (`only when tracked`).
   - Include `<archive-path>` unless `git -C <repo> check-ignore -q -- <archive-path>` exits 0 (ignored -> ask once per commit run via native question tool before commit: `Include tracked deletions, skip archive destination (Recommended)`, `Exclude old paths from this commit`).
   - Apply the answer to `<old-path>` in-scope membership for all tracked paths in this commit and note the outcome in the report.
   - Git failure (hook reject, non-fast-forward) -> keep `DONE`, report per repo `commit=<short-sha|none> push=<ok|skipped|failed: reason>`; continue remaining repos. Brief rollup already applied in step 5.
   - Incomplete review -> ask via native question tool: `Provide missing scope/base or correct and rerun failed Git checks (Recommended)`, `Inspect working tree without setting DONE (keep status incomplete)`, `Stop here`.
   - Working-tree inspection keeps status unchanged (never DONE); other options STOP. Review stays incomplete until all failed checks succeed and all in-scope sources inspected.
