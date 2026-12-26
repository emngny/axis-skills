---
name: ax-code
description: Implement a READY plan or confirmed S brief with tests and verification. Use when user asks to execute a plan, build the feature, or start coding.
---

# Skill: ax-code (Strict Plan Execution)
- Stage precedence: active skill supersedes same-chat earlier-stage rules; its gates expire when the next skill loads. Safety stops of the active skill always apply.

## Locate AXIS
- Shared Locate: first need this chat -> read `../ax-init/shared.md` §Locate once; reuse in chain, never re-read; missing/unreadable -> mini-Locate below + warn `shared.md missing; using mini-Locate`; else §Locate absent -> mini-Locate below + warn `shared.md §Locate absent; using mini-Locate`.

### Mini-Locate
- Collect `.axis/context.md` matches cwd, ancestors to root, child repos; uniq; 0-> load `ax-init` (§Skill loading): host skill tool/equivalent else read installed `ax-init/SKILL.md` in project `.agents/skills/` then `~/.agents/skills/`
- 1 match -> `<axis_root>`. Multiple -> ask exact path, nearest `(Recommended)` (self, ancestors upward, children)
- In-chat reuse; cancel -> stop, modify no files
- Preferences: read `## Preferences` in `.axis/context.md`; stored applies unasked (announce); absent/unknown -> ask
- Read context+GLOSSARY; `## ADR Index`: match (uncertain:read), rebuild stale/missing, malformed->all
- In memory only here; only ax-init creates; grill/code append; no rewrite
- Brief/Plan links are filenames only in `<work_dir>` root
- `Work Dir:` preserve

## Objective
Implement the selected plan exactly as specified, including unit tests (unless waived) and any planned ADR, with zero scope creep.

## Artifact Identity
- Run `node <axis_root>/.axis/axis.mjs discover --json <work_dir>` once; nonzero exit -> stop, report exact command and stderr, never fall back to human lines.
- Explicit selection path missing or outside `<work_dir>` -> stop, report the path; never candidate-listing fallback (ADR-0006).
- Explicit selection by filename matches no record -> stop, report the name and `no matching entry`; no fallback offer.
- Explicit selection matches a record with `eligible:false` -> stop, report record `reason` verbatim; do not offer that entry.
- Candidate pool = records with kind `READY_PLAN` or `LOCKED_S_BRIEF` with `eligible:true`; present exact resolved paths. Exactly one eligible record -> auto-select it, announce `Auto-selected only candidate: <exact path>`;
  a single `LOCKED_S_BRIEF` auto-selects like `READY_PLAN`; multiple -> native question tool, every exact path, `None—provide an exact path (Recommended)`.
- Selected `LOCKED_S_BRIEF` with Implementation Steps -> proceed without a plan; cancel/dismiss -> stop, modify no files.
- `MARKERLESS_IN_PROGRESS` (`eligible:false`) -> never resume, recovery prompt only.
  - Before any selection, list every markerless `IN_PROGRESS` plan by exact resolved path (plain text, one per line).
  - Ask: `Stop here (Recommended)`, `Reset to READY (no code written)`, `Return plan to DRAFT and run ax-resolve`.
  - Multiple markerless plans -> first ask which exact path (include `Stop here (Recommended)`), then ask the action above for the selected plan.
  - `Return plan to DRAFT and run ax-resolve` -> `node <axis_root>/.axis/axis.mjs set-status <selected plan path> DRAFT --clear-marker`, then as step 4 (no `- Deviation:` record; written code stays).
  - Markerless `IN_PROGRESS` plan with code already written -> recovery prompt above; never resume.
- `IN_PROGRESS_S_BRIEF`/`IN_PROGRESS_BRIEF` (`eligible:false`) -> recovery prompt only; list exact resolved paths (plain text, 1/line) pre-selection.
  - S brief -> ask `Resume S brief (Recommended)`, `Reset brief to LOCKED (code may be written; Partial code header if present)`, `Stop here`; Resume -> map Implementation Steps to existing code.
  - `IN_PROGRESS_BRIEF` -> ask `Reset brief to LOCKED (no code written) (Recommended)`, `Stop here` (no Resume).
  - Reset -> `set-status <brief path> LOCKED`; re-offers as `LOCKED_S_BRIEF`/`LOCKED_BRIEF` (`/ax-plan`); Stop/cancel -> no edits.
- `BLOCKED_READY_PLAN` (`eligible:false`) -> print record `reason` verbatim, never enters selection, follow record `next` (`/ax-resolve` broken Depends-On; `/ax-code` first non-DONE prereq), else stop.
- `IN_PROGRESS_PLAN` (`eligible:true`) -> resume only when explicitly selected; `IN_PROGRESS` plan with code already written -> never offer `Reset to READY`; resume it and use step 4 `Return plan to DRAFT and run ax-resolve` to exit.
  - No `READY_PLAN` or `LOCKED_S_BRIEF` record + exactly one `IN_PROGRESS_PLAN` record -> ask: `Resume this plan (Recommended)`, `Reset to READY (no code written)`, `Stop here`.
  - Two or more `IN_PROGRESS_PLAN` records -> list every matching exact path; native question tool which to resume (one option per exact path plus `None—stop here (Recommended)`); never auto-select.
- Any other record -> stop, report its `reason` verbatim and follow record `next`; cancel/dismiss -> stop, modify no files.
- No records at all (empty `--json` array) -> dated brief candidates first; none -> `/ax-grill`; else `/ax-plan`; cancel/dismiss -> stop, modify no files.
- Brief file not found -> stop, no listing fallback.
- Resolve `**Brief:**` filename-only inside `<work_dir>` root; the resolved path must exist inside `<work_dir>`; both filenames dated -> date must match exactly and plan topic equals brief topic or starts with `<brief-topic>-` (sub-plan).
- Missing/out-of-directory link, identity mismatch, or conflict with current-job selection -> stop execution; direct user to `/ax-resolve`; matched brief missing -> `/ax-grill`.
- Use selected plan and linked brief paths throughout; never substitute fixed legacy paths for dated artifacts; never rename/delete artifacts.

## Hard Gates
- Apply `Artifact Identity`, then check gates in order:
  - S brief selected (explicitly by exact path, or via a LOCKED_S_BRIEF record) -> proceed to S execution below.
  - No plan exists -> stop, direct user to `/ax-plan`.
  - A new implementation requires `**Status:** READY`.
  - An explicitly selected resume requires `**Status:** IN_PROGRESS` and `**Implementation started from:** READY`.
  - `DRAFT` plan -> `/ax-resolve`.
  - `IN_PROGRESS` plan without marker is never sent to `/ax-resolve` directly: recovery prompt above.
  - `READY_FOR_REVIEW` or `DONE` plans -> `/ax-review`.
- Start new implementation only when one AXIS location selected, brief+plan exist, plan `READY`.
- Resume only explicitly selected `IN_PROGRESS` plan with READY provenance marker.
- NEVER start a sub-plan whose `**Depends-On:**` prerequisite is not DONE; plan stays READY.
- NEVER add features, refactors, or architectural changes outside selected plan.
- NEVER mark done until unit tests written (unless the linked brief's ## Test Waiver has a reason other than exact `None`) and all verification commands pass.
- Work on current branch; never create a branch or commit during implementation.
- DELEGATE token-heavy read/search/verify tasks (verbose test/lint/build logs, call-site checks) to subagent if host supports it; returns failing names + root causes.
- ALWAYS ask user questions (incl. handoff) via host native question tool, multiple-choice, exactly one `(Recommended)` (except stored preferences); plain text fallback only if no tool.
- Once per chat before `axis.mjs`: `node <canonical> sync --diff <axis_root>/.axis/axis.mjs <canonical>` (`<canonical>` = first existing candidate per `../ax-init/shared.md` §Sync gate).
  Sync gate contract: `../ax-init/shared.md` §Sync gate (read once per chat, reuse in chain, never re-read); missing/unreadable/§Sync gate absent -> fallback+warn `shared.md missing; using embedded sync gate`.
- Fallback: ask -> Update axis.mjs (Recommended), Show diff, Keep existing (diff: Update axis.mjs (Recommended) / Keep existing);
  update sibling verbatim (Preference applied: axis-sync=update; error -> stop, report path/error); keep/unanswered local copy; remember only via always-wording (Preference saved: <key>=<value>).
- `axis.mjs` missing -> load `ax-init` per ../ax-init/shared.md §Skill loading to create it. Exit nonzero -> stop, report exact path/command/exit, edit nothing further.

## Workflow
1. **Gate Check:** Apply `Locate AXIS` + `Artifact Identity`. Read exact linked brief, selected plan paths, `<axis_root>/.axis/context.md`.
   - New implementation: run `node <axis_root>/.axis/axis.mjs check-deps <selected plan path>` (missing/cycle/non-DONE prereqs; exit `0` = `OK`).
   - Nonzero exit -> stop, report exact stderr output, edit nothing; plan stays `READY`; broken sibling -> `/ax-resolve`; non-DONE prerequisite -> blocked chain above.
   - All prerequisites DONE -> verify `**Status:** READY`, then run `node <axis_root>/.axis/axis.mjs set-status <selected plan path> IN_PROGRESS --marker-ready` before edits.
   - Baseline step: rewrite each `Unknown—ask at review` cell in `Repository Review Bases` to `Commit: <HEAD>` via `git -C <repo> rev-parse HEAD` (explicit `Branch:`/`Commit:` rows stay; failure -> leave `Unknown`, report in chat).
   - Before edits, run all Verification commands; record first bullet under plan `## Verification`: `- Baseline: PASS <passed>/<total>` or `- Baseline: FAIL <test names>`.
     - Existing non-placeholder `- Baseline: PASS|FAIL ...` at current `HEAD`, no edits since -> reuse it.
     - Large repos: scoped/targeted baseline ok (note scope in `- Baseline:`); final runs every command.
   - Baseline FAIL -> record names, proceed; pass iff failures stay within baseline; fix new ones.
   - Explicit resume: verify `**Status:** IN_PROGRESS` + marker, retain both; Never add the marker to an existing `IN_PROGRESS` plan.
   - Resume: map Atomic Steps to code, record leftovers, do only those, run every `Verification` command; refuse `READY_FOR_REVIEW` until done.
   - Crashed `IN_PROGRESS`: `Reset to READY` -> `node <axis_root>/.axis/axis.mjs set-status <plan path> READY --clear-marker`; selection itself is the no-code declaration (no git check; never auto; cancel -> no edits).
   - S execution: run `node <axis_root>/.axis/axis.mjs set-status <selected brief path> IN_PROGRESS` after selection before edits (failure -> stop, report exact command/exit, edit nothing); follow Implementation Steps; Verification = Acceptance Criteria + context test commands.
     Snapshot `git status --porcelain` before first edit (baseline; baseline-dirty = pre-session); track created/modified paths.
   - S completion: all pass -> run `node <axis_root>/.axis/axis.mjs set-status <selected brief path> READY_FOR_REVIEW`.
   - S verification: baseline + 3-attempt cap; report `Baseline:` and `Fix attempts: N/3` in chat output; `**Fix attempts:** N/3` under `**Size:**` in place (resume reads header).
     - Exact context test commands already passed in this chat, no edits since -> reuse that result as `Baseline:`.
     - Post-pass fix-loop failure/stop from READY_FOR_REVIEW -> IN_PROGRESS; re-enter via recovery prompt.
   - S criteria exceeded mid-flight (no `(approved exception)`) -> write `**Partial code:** <path> (modified), <path> (created)` header (all written files) under `**Fix attempts:**` BEFORE asking.
   - Ask `Continue as full flow (Recommended)`, `Stop here`; both run `set-status <selected brief path> LOCKED` first.
     - Full-flow -> rewrite Size (drop marker; **Size:** M (<=5 files and <=8 steps), else **Size:** L; keep **Status:** LOCKED), then load `ax-plan` per ../ax-init/shared.md §Skill loading.
     - Stop here -> ask `Keep written code (Recommended)`, `Revert written code`; Keep -> end.
     - Revert per `**Partial code:**`: staged -> skip + warn (unstaged stays); pre-session-dirty tracked -> show `git diff -- <path>`, revert only on per-file approval (unapproved stays + warn).
     - Clean tracked -> `git checkout -- <path>` (no per-file prompt; listed once); created -> show list, remove only approved (pre-existing untracked untouched); trim `**Partial code:**` header to survivors (delete if none); end.
   - Brief carrying `**Size:** S (approved exception)` -> skip the S-boundary stop; execute as S regardless of file/step counts.
   - M criteria exceeded mid-flight (plan `**Size:** M` grows past (>5 files or >8 steps)) -> print a 1-line note and continue under `L` handoff; do not stop or ask.
2. **Execute Strictly:** Follow `Atomic Steps` in exact order. Reuse every helper in `Reuse & Patterns` and match all `Contracts & Error Behavior`.
3. **Verify:** Run every `Verification` command (tests, lint, build); fix failures from your changes, re-run until green.
   - All verification commands pass -> run `node <axis_root>/.axis/axis.mjs set-status <selected plan path> READY_FOR_REVIEW` (never `DONE`).
   - Fix loop maximum 3 attempts; per failed rerun (fix + rerun) record `- Fix attempts: N/3` (S: `**Fix attempts:**` in place)
   - Third failure -> stop, native question tool prompt `Fix loop exhausted after 3 attempts.`
     - Plan work options: `Stop here (Recommended)`, `Try one more fix`, `Return plan to DRAFT and run ax-resolve`.
     - `S` brief options: `Stop here (Recommended)`, `Try one more fix`.
   - `Return plan to DRAFT and run ax-resolve` -> see step 4.
   - Another attempt -> reset counter to 0/3 (S: header).
4. **Blocker Escalation:** Codebase contradicts plan -> STOP, native question tool; never silently improvise.
   - Plan work options: `Stop here (Recommended)`, `Return plan to DRAFT and run ax-resolve`, `Continue despite contradiction`.
   - `S` brief options: `Stop here (Recommended)`, `Continue despite contradiction`.
   - `Return plan to DRAFT and run ax-resolve`:
     - Record `- Deviation: <contradiction + touched files>` in plan Verification.
     - Run `node <axis_root>/.axis/axis.mjs set-status <selected plan path> DRAFT --clear-marker`, then load `ax-resolve` per ../ax-init/shared.md §Skill loading.
     - Written code stays in tree (no revert); re-READY resume maps existing code to Atomic Steps.
   - `Continue despite contradiction` -> plan records `- Deviation: <contradiction + touched files>` in Verification; `S` reports the deviation in chat only (brief body unchanged); continue.
5. **Report & Handoff:** Print concise summary of modified/created files + verification results.
   - For a plan: read `Size:**` from the selected plan header; missing/unrecognized -> L.
   - `auto-continue=on` + S brief or plan `Size:** M` -> load `ax-review` per ../ax-init/shared.md §Skill loading unasked (`Preference applied: auto-continue=on`).
   - `auto-continue=on` + plan `Size:** L` (or missing/unrecognized) -> print `auto-continue ignored for fresh-chat handoff`, then ask the plan question below.
   - At `ask`, add `Continue and remember auto-continue` (not Recommended) if cap allows (4->5), else always-wording saves `auto-continue=on`.
   - For an `S` brief: native question tool: *"Implementation & tests complete. Continue with `ax-review` in this chat?"* (Options: `Continue with ax-review in this chat (Recommended)`, `Start fresh chat & run ax-review`, `Fix something first`, `Stop here`).
   - For a plan: native question tool: *"Implementation & tests complete. Start a fresh chat for `ax-review`?"* (Options: `Start fresh chat & run ax-review (Recommended)`, `Continue with ax-review in this chat`, `Fix something first`, `Stop here`).
   - Continue -> load `ax-review` per ../ax-init/shared.md §Skill loading same chat; never ask to re-run command.
   - Start fresh chat -> print handoff block (bare `/ax-review`, then selected reviewed plan path next line; for S work selected brief path), end.
   - Hosts without slash commands: steps (1)-(3) run in-chat; step (4) prints "open a new chat, load skill ax-review via the chain in ../ax-init/shared.md §Skill loading, then give the printed path" (explicit selection).
   - Fix something first -> S: `node <axis_root>/.axis/axis.mjs set-status <selected brief path> IN_PROGRESS` before fix edit (no review candidacy until re-pass);
     for plan work `set-status <selected plan path> IN_PROGRESS` (`**Implementation started from:** READY` marker from step 1 remains).
     Round start -> reset to 0/3 (plan: `- Fix attempts: 0/3`; S: header + chat); 3-attempt cap per round.
   - Apply fix, re-run step 3 verification; all pass -> plan `READY_FOR_REVIEW`, S completion (step 1), repeat handoff.
   - Loop repeatable, full status reset + re-run; stop before pass -> plan IN_PROGRESS, S brief stays IN_PROGRESS (never READY_FOR_REVIEW with unverified edits).
   - Stop here -> end.
