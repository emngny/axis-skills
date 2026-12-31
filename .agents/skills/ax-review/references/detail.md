## Objective
Review current changes against the selected plan and project constraints.

## Artifact Identity
- Linked brief read in full for step 4 AC audit (plan primary scope); never rename/delete artifacts.

## Hard Gates
- NEVER comment on formatting, whitespace, lintable style.
- NEVER modify code during review unless user explicitly chooses handoff fixes or approves a context.md drift update or a learning-loop glossary/ADR proposal.

## Workflow
1. **Load Inputs & Scope:** Apply `Locate AXIS` + `Artifact Identity`.
   - S scope: brief Implementation Steps files; none -> REVIEW INCOMPLETE. Repo missing/ambiguous -> ask scope.
2. **Choose and Verify Base Per Repository:**
   - Review round determination: count lines starting '- Review round:' in selected plan ## Verification; current round = count + 1. Fix-attempt resets do not change the count.
   - Delegation gate (Step 3): round 1 -> existing delegation rules; round 2 + Size L (plan Size; missing/unrecognized = L) -> delegated step 3 inspection; all other rounds/sizes -> inline (S brief may inline per Hard Gates).
   - Scope selection gate, per repo: `<pathspec>` = current plan File Map paths (S briefs: Implementation Steps paths) verbatim; no subtraction from it.
   - Prereq filter (plans only; S briefs: none): read transitive prereq File Maps via **Depends-On:** chain, checking **Status:** DONE, in `<work_dir>` root then `<work_dir>/archive/`;
     prereq-only paths = prereq File Map paths not in current File Map; missing/unreadable/non-DONE prereq -> no filter, normal warning, review continues.
   - Every collection and base-verification command in Steps 2-3 uses `-- <pathspec>`: git diff --cached --name-only, git diff --name-only, git ls-files --others --exclude-standard.
   | Condition | Action | Stored / Outcome |
   | :--- | :--- | :--- |
   | `Commit:` base recorded in plan | Skip scope prompt; review_scope = committed+working-tree (Commit base); stored `review-scope` never overrides this row | — |
   | Stored `review-scope=full` (except `Commit:` base row) | Apply unasked (`Preference applied: review-scope=full`), record as review_scope | — |
   | Stored `review-scope=working-tree` (except `Commit:` base row) | Conditional apply: see committed-in-scope guard bullet below | `Preference applied: review-scope=working-tree` when applied. |
   | Scope question (ask, or stored working-tree with non-empty committed in-scope diff) | `Full review (committed + working tree) (Recommended)`, `Full review and remember`, `Review working-tree changes only`, `Working-tree only and remember` (cap <4 -> drop remember). | Record review_scope; remember saves `review-scope=full|working-tree`, one-off writes nothing. |
   | Scope question canceled | Stop | -> stop, report REVIEW INCOMPLETE, never PASS. |
   | No dirty in-scope path and guard not tripped | Skip scope prompt | Branch-base flow unchanged. |
   | review_scope = working-tree | skip all base verification below (show-ref, cat-file, merge-base, committed comparison) | Inspect step 3 sources; committed excluded (note in report); never REVIEW INCOMPLETE (except no inspectable changes, step 3). |
   | review_scope = committed+working-tree (Branch/Unknown base; `Commit:` -> Commit row) | Branch-base flow (incl. ADR 0004) | Review `<merge-base>..HEAD` + working tree. |
   | Unborn HEAD (`git rev-parse --verify -q HEAD` nonzero) | Committed source empty; skip base verification regardless of base row; keep working-tree sources | PASSED reachable. |
   - Stored `review-scope=working-tree` guard (runs BEFORE the review_scope=working-tree row): applies unasked only when committed in-scope diff
     `git diff <base> HEAD -- "<pathspec>"` is empty. Base = Branch base per Base Type rows (`Commit:` base row above wins first); base resolution
     (show-ref, cat-file, merge-base, incl. Unknown->default-branch derivation per Base Type rows) is required even when stored scope is working-tree.
     Before base resolution: Unborn HEAD -> committed diff empty -> apply stored working-tree unasked. Non-empty committed in-scope diff -> fall through to scope question row.
   - General: run Git in affected repo (`git -C "<repo>"`); retain exit status/error; never pipe away status; branches fully qualified `refs/heads/<name>` or `refs/remotes/<remote>/<name>`; never infer target/invent history.
   - Failed required Git command -> repo incomplete (record repo/cmd/exit/error; never empty, continue others); optional only if labeled with expected result; no `PASSED` while incomplete.
   | Base Type | Required Checks | On Failure |
   | :--- | :--- | :--- |
   | Branch ≠ `Unknown—ask at review` | `git show-ref --verify --quiet <ref>` && `git cat-file -t <ref>` === `commit`; `git merge-base <ref> HEAD`; `git diff <merge-base> HEAD -- "<pathspec>"` | Reject tag/non-commit; ask exact ref. |
   | `Unknown—ask at review` | Derive, offer default branch recommended: `git symbolic-ref -q refs/remotes/origin/HEAD` -> prefer `refs/heads/<branch>`, else `refs/remotes/origin/<branch>`, else `refs/heads/main`; verify as `Branch:` above | Ask exact default branch ref only if chain fails. |
   | `Commit: <full-object-id>` | `git rev-parse --show-object-format` (`sha1`=40 / `sha256`=64 hex); `git cat-file -t <id>` === `commit`; `git diff <id> HEAD -- "<pathspec>"` | Reject abbreviations/malformed/non-commit; ask full commit ID. |
   | Root-commit exception (`git rev-parse --verify --quiet HEAD^` nonzero + user explicitly selects) | Runtime empty tree, never hardcoded (PS: `$null \| git hash-object -t tree --stdin`, cmd: `< NUL`, POSIX: `< /dev/null`); `cat-file -t` === `tree`; `git diff <empty-tree> HEAD -- "<pathspec>"` | Never use when parent exists. |
3. **Inspect Every Change Source Separately** per repo:
   - Committed (`git diff <base> HEAD -- "<pathspec>"`; unborn HEAD -> committed source empty, committed diff skipped), Staged (`git diff --cached -- "<pathspec>"`), Unstaged (`git diff -- "<pathspec>"`).
   - Untracked (`git ls-files --others --exclude-standard -- "<pathspec>"`; read each file; directory/unreadable -> repo incomplete; never stage).
   - After collection, the main agent unions the in-scope changed paths from committed/staged/unstaged/untracked (per review-scope) and dedupes; skip the risk-paths call entirely when a repo's path list is empty.
   - Otherwise run `node "<canonical>" risk-paths <repo-relative paths...>` per repository; exit 1 -> group D eligible.
   - `risk-paths` exit 1 is expected signal, not a failed check; exit 2 -> report command + stderr and stop per §Sync gate absent-command pattern (load ax-init per ../ax-init/shared.md §Skill loading).
   - Every command required (except unborn-HEAD committed diff, risk-paths exit 1 match signal); nonzero = failed check. No inspectable changes -> `REVIEW INCOMPLETE`.
4. **Audit 6 Dimensions:**
   - Round-1 plan fan-out: 3 fresh inspection groups — A Plan Fidelity + Brief Acceptance Criteria; B Correctness + Security & Perf; C Tests & Naming + ADR & Constraints; plus conditional group D Security-focused only when `risk-paths` matched (step 3).
   - Merge group findings + per-repo/source records into one mandatory inspection record; retry only a failed group; no parallel support -> run groups sequentially; inline exceptions unchanged.
   - Group D scope: security-focused (auth/data/schema/secret exposure, injection, unsafe defaults); fresh subagent per brief; merged into the one inspection record.
   - Group D spawn form follows the round base rule: delegated rounds -> fresh subagent; inline rounds (S-brief round-1, M/S fix-loop, L round>=3) -> main agent inspects D inline within the devil's-advocate record.
   - Inspection-mode READY plan reviews count as round 1 for D.
   - Group D retrigger: security findings are exactly group-D-originated findings (classification by origin group, no severity-tag inference).
   - D re-runs in a later round iff a D-originated MEDIUM+ finding remains open (unfixed and unwaived in the user-facing report); LOW-only or waived/closed -> no re-run.
   - **Plan Fidelity:** Missing steps, wrong error codes, scope creep.
   - **Brief Acceptance Criteria:** audit every Acceptance Criterion; uncovered/failed AC -> HIGH finding (evidence=command+result in record -> covered).
   - **Correctness:** Logic bugs, races, null/boundary failures.
   - **Security & Perf:** Injection, auth/data leaks, N+1, wasted allocations.
   - **Tests & Naming:** Missing edge-case assertions (absence under a Test Waiver reason other than exact `None` is not a finding); `GLOSSARY.md` violations.
   - **ADR & Constraints:** Violations of `context.md` or `docs/adr/`. Flag contradicted `context.md` facts as `LOW` `context.md drift`; never edit.
5. **Report:**
   - Output only actionable findings by severity: `CRITICAL` bugs/security/data loss; `HIGH` plan deviation/broken edge cases/missing unit tests (brief with Test Waiver reason other than exact `None`: missing-unit-tests HIGH suppressed);
     exact `None` brief -> missing-unit-tests HIGH kept; `MEDIUM` perf/maintainability/glossary; `LOW` cleanup.
   - Omit empty tiers; each finding: `- \`file:line\` — issue + 1-line fix`.
   - `PASSED: Ready to ship.` only when scope+bases complete, inspectable changes, no findings.
   - On every completed review round, append '- Review round: <n> (subagent)' or '- Review round: <n> (inline)' (matching how this review inspected) to selected plan ## Verification (plan reviews only; S briefs write no round line).
   - Also applies in inspection-mode READY plan reviews (line appended; no status/DONE/archive change).
   - **Learning Loop:** Run once per review session immediately before any `complete` call on `PASSED`, LOW-only `Finish review`, or waived `Finish review`; skip `REVIEW INCOMPLETE`, inspection mode, and prior-`DONE` (no `complete`).
   - Apply `learning-loop: ask|on|off` preference (absent = ask): stored value (ask/on/off) announces `Preference applied: learning-loop=<value>` once; absent announces nothing; `off` -> skip.
   - Collect current review-session findings (all rounds, incl. fixed/waived) plus `## Decisions & Edge Cases` rows from the last 10 archived brief/plan files in `<work_dir>/archive/` sorted by embedded YYYY-MM-DD date descending, tie-break filename ascending (read only those rows).
   - Normalize text (lowercase, collapse whitespace, strip punctuation); pattern = same normalized Decision phrase or finding category in >=2 collected items; skip patterns already covered by `GLOSSARY.md` or ADRs.
   - Propose at most 2 candidates with evidence refs (archive file+section or finding file:line); per candidate ask `Save to GLOSSARY (Recommended)`, `Record ADR`, `Skip`.
   - Write only on approval using existing glossary/ADR formats; no candidate -> no question/output.
   - Missing/empty `<work_dir>/archive/` -> scan current review-session findings only; malformed archive row -> skip that row, continue.
   - Complete on `PASSED`, LOW-only `Finish review`, or waived `Finish review (waive MEDIUM)` / `Finish review (waive HIGH)` (no CRITICAL; `CRITICAL` never DONE; waived listed in report, no plain `PASSED`) when prior `**Status:**` is `READY_FOR_REVIEW`:
     - Run `node "<axis_root>/.axis/axis.mjs" complete --dry-run "<selected plan or S-brief path>"`.
     - Then run `node "<axis_root>/.axis/axis.mjs" complete "<selected plan or S-brief path>"`.
     - After successful `complete` sets `DONE` (skip prior-`DONE`, DONE-not-set, inspection mode): if `axis-update` pref != off and cache fresh-or-refetched shows newer, not dismissed/snoozed, append ONE info line
       `Update available: <v> (run node "<axis_root>/.axis/axis.mjs" doctor --check-upstream)`; no question, no exec, complete ordering unchanged.
   - Prior `DONE` -> unchanged; output `PASSED: status already DONE. Next step for new work: /ax-grill.`
   - Other status -> output `PASSED: DONE not set — prior status is not READY_FOR_REVIEW.`; route by status: READY/IN_PROGRESS -> `/ax-code`, DRAFT -> `/ax-resolve`, missing/unrecognized -> report exact status, direct to owning skill.
   - Never set `DONE` on incomplete review.
6. **Handoff:**
   - Inspection mode: skip this handoff entirely — report findings, stop; no fix options or status command.
   - Stale context facts flagged -> ask wrt diff lines: `Update context.md (Recommended)`, `Leave unchanged`; approved -> edit (one of the two Hard Gates exceptions).
   - Ask *"Review complete. Next step?"* with `Fix CRITICAL & HIGH issues`, `Fix all findings`, `Finish review` (or `Finish review (waive MEDIUM)` when no `CRITICAL`/`HIGH` and `MEDIUM`; `Finish review (waive HIGH)` when no `CRITICAL` and any `HIGH`).
     - Plan also offers `Return plan to DRAFT and run ax-resolve` here.
   - Recommended: CRITICAL/HIGH -> first; MEDIUM -> second; else `Finish review`.
   - Fix start (plan): record pre-loop `**Status:**` + marker presence; reset and record `- Fix attempts: 0/3` in plan `## Verification`; `set-status "<reviewed plan path>" IN_PROGRESS` (no marker).
   - S brief from READY_FOR_REVIEW: `set-status "<linked brief path>" IN_PROGRESS` before fixes (no marker); reset **Fix attempts:** header 0/3; stays IN_PROGRESS through fix rounds.
   - Apply fixes, re-run verification. `set-status` below uses `node "<axis_root>/.axis/axis.mjs"`.
   | Work Kind | Pre-Loop Status | Pass Outcome | Fail Outcome |
   | :--- | :--- | :--- | :--- |
   | Plan | `READY_FOR_REVIEW` | `set-status READY_FOR_REVIEW` -> re-run review from step 2 (round 2 + Size L: delegated step 3 inspection to subagent, per-source record mandatory; else inline by the main agent, devil's-advocate record mandatory), reusing stored `review_scope` | leave IN_PROGRESS (marker present or absent; never restore READY_FOR_REVIEW), see post-loop increment once, report failure, no DONE re-review |
   | S brief | `READY_FOR_REVIEW` | pass -> `set-status "<linked brief path>" READY_FOR_REVIEW`, then as Plan pass row; S brief re-reviews inline at every round (L round-2 delegation does not apply) | S brief verification fails -> brief stays IN_PROGRESS, see post-loop increment once, report failure, no DONE re-review |
   - Post-loop fail: increment `- Fix attempts: N/3` first, once per failure (S: **Fix attempts:** header).
     - N<3: ask "Fix verification failed. Next step?" — `Fix again (Recommended)`, `Return plan to DRAFT and run ax-resolve` (plan), `Stop here`.
     - N=3: ask `Fix loop exhausted after 3 attempts.` — `Stop here (Recommended)`, `Try one more fix` (reset 0/3, continue), `Return plan to DRAFT and run ax-resolve` (plan).
     - Fix again / Try one more -> continue same session, pre-loop status retained (S: IN_PROGRESS).
   - Return plan to DRAFT: `set-status "<reviewed plan path>" IN_PROGRESS`, `set-status "<reviewed plan path>" DRAFT --clear-marker`, load `ax-resolve` per ../ax-init/shared.md §Skill loading; code stays.
   - Stop here -> end turn (plan/S brief IN_PROGRESS).
   | Choice | Gate | Action / Guard |
   | :--- | :--- | :--- |
   | `Finish review` (incl. waived) + `DONE` | Plan/S brief `READY_FOR_REVIEW` -> `DONE` via S PASSED, LOW-only or waived Finish | Committable in-scope changes: stored `commit` applies unasked (`Preference applied: commit=<value>`): `commit` -> commit, `commit-push` -> commit, then push through the Commit & Push row (default-branch guard applies), `never` -> no commit, report `commit=none (preference)`. At `ask`: `Commit and remember (Recommended)`, `Commit & Push and remember`, `Do nothing and remember`, `Commit (once only)` (plain=once, remember=stored; cap <4 -> drop remember variants in order Commit&Push, Do nothing, Commit; plain `Commit (Recommended)`, `Commit & Push`, `Do nothing` remain). Else do not ask; end. |
   | `Finish review` (incl. waived) no `DONE` | Findings remain or prior not `READY_FOR_REVIEW` | do not ask; end. |
   | `Commit` | Non-empty in-scope list (skip empty; never `git commit --` without paths) | `git -C "<repo>" add -- "<in-scope paths>"` + `git -C "<repo>" commit -m "<message>" -- "<in-scope paths>"` (plan-title message; pre-staged out-of-scope stay out). |
   | `Commit & Push` / `Commit & Push and remember` | Commit above; `git -C "<repo>" branch --show-current` + `git -C "<repo>" remote get-url origin` | No `origin`/detached -> skip push. Default-branch guard precedes stored `push-default-branch` -> guard row below; Else `git -C "<repo>" push origin <branch>`. |
   | Default-branch guard | `main`, `master`, or matches `origin/HEAD`, checked before stored `push-default-branch` | stored `blocked` -> skip push, keep commit, `push=skipped: default branch preference`; absent/`ask`/unknown/legacy `allowed` -> ask row below (never pushes unasked). |
   | Default ask | Stored `ask`, absent, unknown, or legacy value on default | `Keep local commit only (Recommended)`, `Push to <branch> anyway (this once)`, `Keep local only and remember` (cap <4 -> drop remember first; keep/unanswered -> skip push, `push=skipped: default branch`). |
   | Default ask remember | `Keep local only and remember` | Update stored `push-default-branch` only (value `blocked`); never bypass guard — default branch still asks/skips next time per stored value + guard. |
   | `Do nothing` | Any | End without commit/push. |
   - In-scope paths per repo = Step 2 gate command union filtered to `<pathspec>` (File Map/reviewed paths; S brief: Implementation Steps).
   - Out-of-scope check: dirty paths outside in-scope -> ask once: `Leave them (Recommended)`, `Include out-of-scope files` (Include appends; Leave leaves + lists).
     Prereq-only paths: no ask, left uncommitted, report-listed as excluded DONE-prereq; Include (asked for other paths) appends them too.
   - Archived artifacts (`<axis_root>` repo): if `git -C "<repo>" ls-files --error-unmatch -- "<old-path>"` exits 0, include `<old-path>` (`only when tracked`).
   - Include `<archive-path>` unless `git -C "<repo>" check-ignore -q -- "<archive-path>"` exits 0 (ignored -> ask once per commit run via native question tool before commit: `Include tracked deletions, skip archive destination (Recommended)`, `Exclude old paths from this commit`).
   - Report `<old-path>`; Git fail -> keep `DONE`, report `commit=<short-sha|none> push=<ok|skipped|failed: reason>`.
   - Incomplete review -> ask: `Provide missing scope/base or correct and rerun failed Git checks (Recommended)`, `Inspect working tree without setting DONE`, `Stop here`.
   - Other options STOP.
