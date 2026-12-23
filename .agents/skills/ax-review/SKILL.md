---
name: ax-review
description: Review repository changes against their execution plan and brief criteria. Use when user asks to review, audit, or check changes before shipping.
---

# Skill: ax-review (Diff & Plan Audit)

## Locate AXIS
- Collect `.axis/context.md` matches: current folder, every ancestor to filesystem root, immediate child Git repos (`.git` file/dir) of current folder; deduplicate by path.
- 1 match -> `<axis_root>`, no asking. Multiple -> ask exact path, never choose automatically; mark nearest-to-current-folder `(Recommended)` (self, ancestors upward, children); wait.
  Question canceled or dismissed -> stop: no location selected, modify no files. Zero matches -> load `ax-init` via the `skill` tool and initialize.
- Treat selected location as `<axis_root>`; read `<axis_root>/.axis/context.md` and `<axis_root>/.axis/GLOSSARY.md`.

- ADRs: use `## ADR Index` in `context.md` (1 line/ADR: repo-relative path — title [keywords]); read in full only matching ADRs (when relevance is uncertain, read it).
- Missing -> generate it on this call in memory from `docs/adr/NNNN-*.md` filename, title, and opening lines (silently, derived data).
- If index line count differs from file count -> refresh (add missing, drop stale) before selecting. Malformed or missing file -> fall back to reading all ADRs.
- Compute in memory only; never write `context.md` here. Only `ax-init` creates the section; `ax-grill` (when recording an ADR) and `ax-code` (when creating a planned ADR) append to it (creating if absent), never rewriting existing lines.

- `Work Dir:`: preserve value (absolute as-is, relative from `<axis_root>`, absent -> `<axis_root>/.axis/work`) as `<work_dir>` for all brief, plan, and handoff paths.
- Stored **Brief:**/**Plan:** links are filenames only inside `<work_dir>` root; date/topic and inside-`<work_dir>` checks unchanged.

## Objective
Perform a high-signal code review of current changes against the selected plan and project constraints.

## Artifact Identity
- Resolve selected plan only when explicitly selected for this job and inside resolved `<work_dir>`.
- Invalid explicit selection (missing/outside `<work_dir>`) -> stop, report; never candidate-listing fallback.
- Else enumerate dated candidates (`02-YYYY-MM-DD-<topic>-plan.md`, `02-YYYY-MM-DD-<topic>-<subtopic>-plan.md`); offer only `**Status:** READY_FOR_REVIEW` (`READY`/`IN_PROGRESS`/`DONE` skipped unless explicitly selected).
- Also enumerate eligible `READY_FOR_REVIEW` S briefs (`01-YYYY-MM-DD-<topic>-brief.md` in `<work_dir>` root, `archive/` excluded, `**Status:** READY_FOR_REVIEW`, `**Size:** S` or `**Size:** S (approved exception)`, `## Implementation Steps`, zero `**Plan:**` lines)
  in the same candidate pool as READY_FOR_REVIEW plans.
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
   - Dirty in-scope path -> ask via native question tool: Full review (committed + working tree) (Recommended) / Review working-tree changes only (excludes committed changes).
   - No dirty -> branch-base flow below unchanged.
   - Record the choice as review_scope for this run; re-runs from step 2 reuse it without asking.
   - Scope question canceled -> stop, report REVIEW INCOMPLETE, never PASS.
   - review_scope = working-tree: skip all base verification below (show-ref, cat-file, merge-base, committed comparison); inspect staged, unstaged, untracked per step 3; committed excluded (note in report); skipped checks complete, never REVIEW INCOMPLETE.
   - review_scope = committed+working-tree: branch-base flow unchanged, incl. ADR 0004 derivation.
   - Git runs in affected repo (`git -C <repo>`); retain exit status/error; never pipe away status.
   - Use repo plan entry; branches only fully qualified `refs/heads/<name>` or `refs/remotes/<remote>/<name>`.
   - **Full branch review:** present `Branch:` row ≠ `Unknown—ask at review` used as-is; skip derivation. `Unknown—ask at review` = absent; derive + offer default branch recommended; ask exact ref only if chain fails.
   - Resolve `refs/remotes/origin/HEAD` via `git symbolic-ref -q refs/remotes/origin/HEAD` -> branch; prefer existing `refs/heads/<branch>`, else `refs/remotes/origin/<branch>`; unresolved/fail -> `refs/heads/main`; fail -> ask exact default branch ref.
   - Namespace first: `git show-ref --verify --quiet <ref>` succeeds; `git cat-file -t <ref>` prints exactly `commit`; rejects tag refs/commit IDs even if names resolve to commits.
   - Base = `git merge-base <ref> HEAD`; compare committed changes with `git diff <merge-base> HEAD` using merge-base commit ID; review committed `<merge-base>..HEAD` + staged/unstaged/untracked changes in every affected repo.
   - `Commit: <full-object-id>`: `git rev-parse --show-object-format` -> only `sha1`/`sha256`; full ID hex only, 40 chars sha1 or 64 sha256; `git cat-file -t <full-object-id>` prints exactly `commit`; `git diff <full-object-id> HEAD` keeps named commit as exact base.
   - Reject abbreviations, malformed IDs, non-commit objects; ask valid full commit object ID.
   - **Root-commit exception:** only when `git rev-parse --verify --quiet HEAD^` exits nonzero and user explicitly selects; empty tree computed at runtime, never hardcoded; shell form in repo uses repo object format:
     - PowerShell: `$null | git hash-object -t tree --stdin`
     - cmd: `git hash-object -t tree --stdin < NUL`
     - POSIX: `git hash-object -t tree --stdin < /dev/null`
   - `git cat-file -t <empty-tree>` prints `tree`; `git diff <empty-tree> HEAD`; never exception when parent exists.
   - Unknown/missing/invalid/ambiguous base -> ask exact branch ref or full commit ID; never infer target/invent history.
   - Failed required Git command (ref/object verify, `merge-base`, committed comparison) -> repo incomplete; record repo/cmd/exit/error; never treat failed output as empty comparison.
   - Continue other repos/sources; no Git command optional; optional only when explicitly labeled optional with expected result.
   - Never claim `PASSED` while any affected repo/required check incomplete.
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
   - Complete review -> ask via native question tool: *"Review complete. Next step?"*
   - Offer `Fix CRITICAL & HIGH issues`, `Fix all findings`, `Finish review` (or `Finish review (waive MEDIUM)` when no `CRITICAL`/`HIGH` and any `MEDIUM`); one `(Recommended)`: CRITICAL/HIGH -> first; else any MEDIUM -> second; else `Finish review`.
   - Either fix option -> fix covered findings this session.
   - For plan work (except pre-loop DONE): Record pre-loop `**Status:**` + whether `**Implementation started from:** READY` marker present; run `node <axis_root>/.axis/axis.mjs set-status <reviewed plan path> IN_PROGRESS`; never add marker during review.
   - For pre-loop DONE: run no set-status command (plan stays DONE, no marker applies); record nothing.
   - For an S brief: run `node <axis_root>/.axis/axis.mjs set-status <linked brief path> LOCKED` before applying fixes (if not already LOCKED; brief loses review candidacy until verification passes again; no marker applies); record nothing.
   - Apply fixes; re-run every plan verification command.
   - S brief verification passes -> run set-status <linked brief path> READY_FOR_REVIEW, then re-run review from step 2 inline by the main agent (no subagent; devil's-advocate record mandatory)
     same run/selected brief, reusing stored `review_scope` without re-asking the scope question; step 5 S PASSED branch applies.
   - All pass + pre-loop `READY_FOR_REVIEW` or `IN_PROGRESS` w/ marker -> `set-status` READY_FOR_REVIEW on plan.
   - Pre-loop `READY` -> `set-status` READY on plan; report that `/ax-code` is still required; loop never sets DONE.
   - Pre-loop DONE -> set-status nothing (plan stayed DONE throughout); skip re-review; report fixes applied, verification result, not re-reviewed, restored status unchanged DONE.
   - Other pre-loop status -> `set-status` recorded value on plan; missing -> leave `IN_PROGRESS`, report.
   - For plan work (except pre-loop DONE): Verification fails -> marker present -> restore nothing: leave `IN_PROGRESS`, report failure, no re-review for DONE decision.
   - For plan work (except pre-loop DONE): Verification fails -> marker absent -> `set-status` recorded pre-loop value (if missing, leave `IN_PROGRESS`), report failure, no re-review for DONE decision.
   - Pre-loop DONE verification fails -> plan stays DONE, report failure, no re-review for DONE decision.
   - S brief verification fails -> brief is `LOCKED` (set at fix start; run set-status LOCKED if not already), report failure, no re-review for DONE decision.
   - Restored `READY_FOR_REVIEW` -> re-run review from step 2 same run/selected plan, reusing stored `review_scope` without re-asking the scope question; apply step 5 DONE gate using exit status as prior status.
   - Restored status not `READY_FOR_REVIEW` -> skip re-review; report fixes applied, verification result, not re-reviewed, restored status.
   - Findings remain -> ask handoff again, then STOP.
   - `Finish review` or `Finish review (waive MEDIUM)` chosen + transitioned to `DONE` this review (plan `READY_FOR_REVIEW` -> `DONE` or S brief `READY_FOR_REVIEW` -> `DONE` via the S PASSED branch or LOW-only Finish or waived-MEDIUM Finish):
     - Affected repo has committable in-scope changes -> ask via native question tool *"Plan is DONE. Commit changes?"* with exactly `Commit (Recommended)`, `Commit & Push`, `Do nothing`.
     - No committable change in any repo -> do not ask; end.
   - `Finish review` or `Finish review (waive MEDIUM)` chosen without transition (plan not `DONE` after step 5: `CRITICAL`/`HIGH` or unwaived `MEDIUM` remain; or prior not `READY_FOR_REVIEW`, incl. prior-`DONE` re-review) -> do not ask; end.
   - Brief rollup already applied in step 5; never set brief DONE here.
   - In-scope paths per repo = union of `git -C <repo> diff --cached --name-only`, `git -C <repo> diff --name-only`, `git -C <repo> ls-files --others --exclude-standard`, filtered to plan File Map/reviewed paths (S brief: brief Implementation Steps targets).
   - Archived artifacts (plan, linked brief, listed sibling plans, or S brief) checked in `<axis_root>` repo: if `git -C <repo> ls-files --error-unmatch -- <old-path>` exits 0, include `<old-path>` in `in-scope paths`.
   - For each tracked `<old-path>`, also include `<archive-path>` unless `git -C <repo> check-ignore -q -- <archive-path>` exits 0 (ignored -> ask once per commit run via native question tool before commit:
     `Include tracked deletions, skip archive destination (Recommended)`, `Exclude old paths from this commit`;
     apply the answer to `<old-path>` in-scope membership for all tracked paths in this commit and note the outcome in the report).
   - `Commit` -> per affected repo with non-empty in-scope list; skip empty-list repo entirely (never `git commit --` without paths).
   - Run `git -C <repo> add -- <in-scope paths>` (staged, unstaged, untracked plan-scope files; archived artifacts only when tracked, plus non-ignored archive destinations).
   - Then `git -C <repo> commit -m "<message>" -- <in-scope paths>`, message drafted from plan title so pre-staged out-of-scope files not committed; out-of-scope dirty files untouched, listed in report.
   - `Commit & Push` -> commit above, then push: branch = `git -C <repo> branch --show-current` (empty = detached); remote = `git -C <repo> remote get-url origin`; no `origin` or detached -> skip push, keep commit, report reason; else `git -C <repo> push origin <branch>`.
   - Default-branch guard: `branch` is `main`, `master`, or matches `origin/HEAD` -> ask `Keep local commit only (Recommended)`, `Push to <branch> anyway`; keep/unanswered -> skip push, keep commit, report `push=skipped: default branch`.
   - Git failure (hook reject, non-fast-forward) -> keep `DONE`, report per repo `commit=<short-sha|none> push=<ok|skipped|failed: reason>`; continue remaining repos.
   - `Do nothing` -> end without commit/push.
   - Incomplete review -> ask via native question tool for missing scope/base or required Git-check correction/retry.
   - Offer: `Provide missing scope/base or correct and rerun failed Git checks (Recommended)`, `Inspect working tree without setting DONE (keep status incomplete)`, `Stop here`.
   - Incomplete working-tree inspection chosen -> inspect staged, unstaged, untracked; report findings; keep plan status unchanged (never DONE); STOP.
   - Other incomplete option -> STOP instead of offering complete-review options.
   - Review stays incomplete until all previously failed required checks succeed and all in-scope change sources inspected.
