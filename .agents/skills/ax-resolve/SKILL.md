---
name: ax-resolve
description: Audit a draft plan, resolve gaps, and mark it READY. Use when user asks to check a draft plan, resolve gaps, or verify readiness before coding.
---

# Skill: ax-resolve (Plan Audit & Resolution)

## Locate AXIS
- Collect `.axis/context.md` matches: current folder, every ancestor to filesystem root, immediate child Git repos (`.git` file/dir); deduplicate.
- 1 match -> `<axis_root>`. Multiple -> ask exact path, mark nearest-to-current-folder `(Recommended)` (self, ancestors upward, children); wait.
- `<axis_root>` already resolved earlier in this chat and still present -> reuse it; do not re-ask.
  Question canceled or dismissed -> stop: no location selected, modify no files. Zero matches -> load `ax-init` via the `skill` tool and initialize.
- Read `<axis_root>/.axis/context.md` and `<axis_root>/.axis/GLOSSARY.md`.
- ADRs: use `## ADR Index` in `context.md` (1 line/ADR: path — title [keywords]); read matching ADRs in full (when relevance is uncertain, read it).
- Missing index -> generate it on this call in memory from `docs/adr/NNNN-*.md`. If index line count differs from file count -> refresh (add missing, drop stale) before selecting. Malformed/missing file -> fall back to reading all ADRs.
- In memory only here: only `ax-init` creates the section; `ax-grill` (when recording an ADR) and `ax-code` (when creating a planned ADR) append to it (creating if absent), never rewriting existing lines.
- `Work Dir:`: preserve value (absolute as-is, relative from `<axis_root>`, absent -> `<axis_root>/.axis/work`) as `<work_dir>`.
- Stored **Brief:**/**Plan:** links are filenames only inside `<work_dir>` root; date/topic and inside-`<work_dir>` checks unchanged.

## Objective
Stress-test the selected plan as a zero-context implementer, fix every gap directly in that plan, and promote `Status: DRAFT` to `Status: READY`.

## Artifact Identity
- Plan selection:
  - Resolve the selected plan only when explicitly selected for this current job and it exists inside resolved `<work_dir>`.
  - Explicit selection invalid (missing, or outside resolved `<work_dir>`) -> stop and report it; never fall back to listing candidates.
  - Otherwise enumerate dated plan candidates (`02-YYYY-MM-DD-<topic>-plan.md`, `02-YYYY-MM-DD-<topic>-<subtopic>-plan.md`).
  - Offer only plans whose **Status:** is DRAFT or READY.
    - Plans in IN_PROGRESS, READY_FOR_REVIEW, or DONE are not offered.
  - Preserve resolved absolute paths.
  - Auto-select only one candidate.
  - Multiple candidates -> ask via native question tool, show every exact path, and include `None—provide an exact path (Recommended)`.
  - Never choose by date or mix jobs.
  - Enumeration finds zero offered plans but at least one plan exists -> print each enumerated plan's exact resolved path with its **Status:** value and route by status, then stop:
    - `DONE` → `/ax-grill` for a new job.
    - `IN_PROGRESS` → `/ax-code`.
    - `READY_FOR_REVIEW` → `/ax-review`.
  - Explicitly selecting a filtered-out plan routes by the same mapping and stops without auditing.
  - Only when enumeration finds zero plan candidates, first check for dated brief candidates.
    - No dated brief candidates -> stop and direct the user to `/ax-grill`.
    - Otherwise -> direct the user to `/ax-plan`.
  - Multiple plans and user selects `None—provide an exact path` -> ask via the native question tool for that exact path before continuing.
  - User cancels or leaves selection unresolved -> stop without treating existing candidates as absent or redirecting to `/ax-plan`.
- Brief pairing:
  - Pair the selected plan with its brief by resolved `**Brief:**` identity: filename-only resolves inside `<work_dir>` root.
  - Filename not found in `<work_dir>` root -> stop.
  - The resolved path must exist inside `<work_dir>`.
  - Both filenames dated -> date must match exactly and plan topic equals brief topic or starts with `<brief-topic>-` (sub-plan).
  - Dated plan without metadata, missing/out-of-directory link, identity mismatch, or conflicting current-job selection -> blocker: ask the user to select/correct the pair; never guess a path.
- Missing brief:
  - Selected plan's linked brief is missing -> stop and direct the user to `/ax-grill`.
  - Patch only the selected plan file (sole exception: step 5 brief-link repair); preserve its path and all other plans.
  - Never rename or delete artifacts.

## Hard Gates
- NEVER write implementation code.
- NEVER leave vague directives, missing error behaviors, or unverified file/symbol paths in the selected plan.
- NEVER set `Status: READY` while any critical ambiguity remains.
- Promote only a plan whose `**Status:**` is `DRAFT` (or re-audit a `READY` plan that has not started).
- NEVER change the status of a plan that is `IN_PROGRESS`, `READY_FOR_REVIEW`, or `DONE`: implementation has started, so stop without editing and report the status.
- Depends-On repair: on a `DRAFT` or `READY` plan, fix/delete/reorder malformed, duplicate, missing-target, or cyclic `Depends-On:` lines so `check-deps` passes; repair only the selected plan file, never set another plan's status.
  - Only when the audit finds a broken Depends-On ring or the user routes for repair; no gating decision here.
- After `Locate AXIS`, apply `Artifact Identity`; if no valid brief/plan pair exists, follow its prerequisite or selection blocker.
- Never use fixed legacy paths in place of resolved artifact paths.
- ALWAYS ask user questions (including handoff) via the host's native question tool as multiple-choice options, with exactly one marked `(Recommended)`.
  - Fall back to plain text only if no such tool exists.
- Once per chat before invoking `axis.mjs`, run `node <sibling-path> sync --diff <axis_root>/.axis/axis.mjs <sibling-path>` (`<sibling-path>` = `../ax-init/axis.mjs` relative to skill dir; skip silently if missing/unreadable; exit `0` = `MATCH`, no prompt/write). (per unchanged local/sibling pair)
  - Exit `3` -> short summary + `Update axis.mjs (Recommended)`, `Show diff`, `Keep existing` (`Show diff` prints unified diff, re-asks `Update axis.mjs (Recommended)` / `Keep existing`).
    - Update -> write sibling verbatim (error -> stop, report path/error); keep/unanswered -> continue with local copy (no re-prompt). Earlier chat decision (same pair, unchanged) -> reuse, no re-prompt; pair changed since decision -> re-ask.
- ALWAYS DELEGATE the step 2 audit inspection — Codebase Reality spot-checks of referenced paths/symbols, File Map vs repository, ADR/context consistency, scan holes, step completeness — to a subagent (when a subagent tool exists), regardless of plan size.
  - Exception: Audit again re-audits run inline by the main agent; the devil's-advocate record rules below apply unchanged.
  - NEVER inspect inline as a substitute when a subagent tool exists, and NEVER waive step 2.
  - Instruct the subagent to return only concrete gaps with `file:line`/plan section plus an inspection record listing each check performed, its result, and any failed command (exact command, exit status, error).
  - Follow-up read/search/verification tasks (codebase exploration, symbol/call-site checks, verbose test/diff analysis) likewise go to a subagent (when a subagent tool exists).
  - NEVER set `READY` without that inspection record (subagent or inline).
    - After retry/fallback is declined (`Stop here`) -> keep `**Status:** DRAFT` and report `RESOLVE INCOMPLETE`.
    - Subagent error, timeout, or incomplete record -> retry once; still failing/incomplete -> ask `Fall back to inline adversarial audit (Recommended)`, `Stop here`. Inline fallback keeps the devil's-advocate rules below mandatory.
  - Host without a subagent tool -> audit inline yourself; inspection record remains mandatory; absent -> RESOLVE INCOMPLETE, keep DRAFT.
    - Inline audit is adversarial: before READY, the inspection record must contain a devil's-advocate section.
    - Count toward it only record lines with a file:line target and an outcome (finding or clear); a heading without referenced lines does not count.
    - At least 2 counted challenges, from at least 2 different categories: boundary value, error path, test gap, broken assumption, scope leak, skipped step, half-specified contract.
    - Adversarial section missing or short -> RESOLVE INCOMPLETE, keep DRAFT.

## Workflow
1. **Load Artifacts & Gates:** Apply `Locate AXIS` and `Artifact Identity`.
   - Read only the selected linked brief and plan paths, then selected AXIS context, glossary, and relevant ADR files.
2. **Audit Against 4 Checks:** delegated to a subagent per Hard Gates (never inline when a subagent tool exists):
    - **Zero-Context Test:** Can a developer execute every step without reading the selected brief or guessing inputs, outputs, error codes, or reused helpers?
    - **Scope & Criteria:** Is every Acceptance Criterion in the selected brief covered? Remove any scope creep.
    - **Codebase Reality:** Spot-check referenced paths/symbols in the codebase. Flag hidden breaking changes, security, or performance risks.
    - **Tests, ADR & Review Scope:** Verify a dedicated unit test step (with setup/edge cases) (skip if linked brief ## Test Waiver has reason other than exact `None`), any flagged ADR in `File Map`, and a `Repository Review Bases` row for every affected repository.
      - Each base must be a fully qualified `refs/heads/<name>` or `refs/remotes/<remote>/<name>` branch ref, a full commit object ID, or `Unknown—ask at review`.
      - That explicit unknown is a review-time question, not a planning blocker.
3. **Resolve Directly:** Patch objective gaps directly into the selected plan path.
   - If patching an `M` plan (`**Size:** M`) exceeds M bounds (>5 files or >8 steps); M inclusion (<=5 files and <=8 steps) -> print a 1-line note, update `**Size:** L` in the plan, and use the `L` handoff; do not stop or ask.
4. **Escalate Trade-offs Only:** For gaps requiring product/architecture decisions, ask critical decision questions in rounds, up to the host question-tool limit per round via the native question tool; spill the remainder to the next round.
   - Repeat rounds while critical decisions remain; patch each answered decision into the selected plan without assumptions.
   - If the user stops or leaves questions unanswered, preserve answered decisions and add an explicit list of unresolved critical issues to that plan.
   - Set DRAFT via `set-status` on the selected plan (same-status no-op when already DRAFT), then STOP.
5. **Lock & Handoff:** Proceed only when every critical ambiguity is resolved, including repository scope; never promote while critical ambiguity remains.
   - Before setting `READY`, verify the linked brief link:
     - Brief `**Status:**` is `LOCKED` and plan filename absent from `**Plan:**` lines -> repair brief: run `node <axis_root>/.axis/axis.mjs set-status <linked brief path> PLANNED`, add `**Plan:** <plan filename>` directly under the `**Size:**` line beside existing `**Plan:**` lines.
     - Brief `**Status:**` is `PLANNED` and this plan's filename is absent from its `**Plan:**` lines -> add `**Plan:** <plan filename>` directly under the `**Size:**` line alongside existing `**Plan:**` lines, then continue.
     - This plan's filename is already present among the `**Plan:**` lines -> continue without editing the brief.
     - Brief `**Status:**` is `DONE` -> do not edit the brief and do not set `READY`: keep `**Status:** DRAFT` and report the terminal brief.
     - Brief status is any other value -> do not edit the brief and do not set `READY`: keep `**Status:** DRAFT` and report the brief mismatch.
   - Only after the brief is `PLANNED` naming this plan **and the subagent's inspection record is present** (or inline record) may `**Status:** READY` be set; if the record is absent, keep `**Status:** DRAFT` and report `RESOLVE INCOMPLETE`.
     - Inline audits also require the adversarial section above; absent or short -> RESOLVE INCOMPLETE, keep DRAFT.
   - Then run `node <axis_root>/.axis/axis.mjs set-status <selected plan path> READY`.
   - Script missing -> load `ax-init` via the `skill` tool to create it. Exit nonzero -> stop, report exact path/command/exit, edit nothing further.
   - When unresolved questions remain, follow step 4 and do not hand off.
   - Otherwise, print a concise 3-5 bullet changelog of what was fixed.
   - If the plan `**Size:** M`, ask via the native question tool: *"Plan is `READY` at `<selected_plan_path>`. Continue with `ax-code` in this chat?"* (Options: `Continue with ax-code in this chat (Recommended)`, `Start fresh chat & run ax-code`, `Audit again`, `Stop here`).
   - Otherwise, ask via the native question tool: *"Plan is `READY` at `<selected_plan_path>`. Start a fresh chat for `ax-code`?"* (Options: `Start fresh chat & run ax-code (Recommended)`, `Continue with ax-code in this chat`, `Audit again`, `Stop here`).
   - On `Continue with ax-code in this chat`, load skill `ax-code` via the `skill` tool and continue in this same chat; never ask the user to re-run a command.
   - On `Start fresh chat & run ax-code`, tell the user to open a new chat and run `ax-code` there, print the handoff block (bare `/ax-code` on its own line, then `<selected_plan_path>` on the next line), then end.
   - Hosts without slash commands: print instead "open a new chat, load skill ax-code via the skill tool, then give `<selected_plan_path>`" (explicit selection).
   - On `Audit again`, return to step 2 inline (no new subagent; devil's-advocate record mandatory); on `Stop here`, end.
   - Use actual resolved `<work_dir>` path.
