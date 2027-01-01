## Objective
Stress-test the selected plan as a zero-context implementer, fix every gap directly in that plan, and promote `Status: DRAFT` to `Status: READY`.

## Artifact Identity
- Brief pairing:
  - Pair the selected plan with its brief by resolved `**Brief:**` identity: filename-only resolves inside `<work_dir>` root.
  - Filename not found in `<work_dir>` root -> stop.
  - The resolved path must exist inside `<work_dir>`.
  - Both filenames dated -> date must match exactly and plan topic equals brief topic or starts with `<brief-topic>-` (sub-plan).
  - Dated plan without metadata, missing/out-of-directory link, identity mismatch, or conflicting current-job selection -> blocker: ask the user to select/correct the pair; never guess a path.
  - PAIRING EXCEPTION: the pairing rules above do not stop a `STALE_READY_PLAN` bad-link repair entry (`next` starts with `/ax-resolve`); defer to the step 5 candidate search. Pairing rules still bind non-excepted entries. `UNREADABLE_ENTRY` defers to its repair subsection below.
- Missing brief:
  - Selected plan's linked brief is missing -> stop and direct the user to `/ax-grill` (except PAIRING EXCEPTION entries above: step 5 candidate search instead).
  - Patch only the selected plan file (sole exception: step 5 brief-link repair); preserve its path and all other plans.
  - Never rename or delete artifacts.
- **UNREADABLE_ENTRY repair:**
  - explicit UNREADABLE_ENTRY -> report record reason verbatim
  - duplicate **Status:** lines present -> instruct manual removal keeping the preamble Status only
  - manual fix needed -> agent edits no file content
  - user confirms manual fix -> rerun discover/select
  - still unreadable after fix -> stop and report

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

## Workflow
1. **Load Artifacts & Gates:** Apply `Locate AXIS` and `Artifact Identity`.
   - Read only the selected linked brief and plan paths, then selected AXIS context, glossary, and relevant ADR files.
2. **Audit Against 4 Checks:** delegated to a subagent per Hard Gates (never inline when a subagent tool exists):
    - Fan-out: 2 fresh audit groups — A Zero-Context Test + Scope & Criteria; B Codebase Reality + Tests, ADR & Review Scope; merge findings + per-repo/source records into one mandatory inspection record.
    - Retry only a failed group; no parallel support -> run A then B sequentially; Audit again inline exception unchanged.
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
     - Brief link bad (`**Brief:**` filename missing/mismatched), PAIRING EXCEPTION entry only (pairing date/topic mismatch):
       strip `02-` + `YYYY-MM-DD-` prefix and `-plan.md` suffix from the plan filename -> plan date+topic; strip `01-` + `YYYY-MM-DD-` prefix and `-brief.md` suffix likewise -> brief date+topic.
       Candidates = briefs in `<work_dir>` root with date == plan date. Set A = candidates whose `**Plan:**` lines name this plan filename; set B = candidates whose topic equals plan topic or where plan topic starts with brief topic + `-`. Use A when A non-empty else B.
       Exactly one in the chosen set -> fix plan `**Brief:**` line to it, then normal step 5 link repair; zero, or more than one -> stop, direct to `/ax-grill`.
     - Brief `**Status:**` is `LOCKED` and plan filename absent from `**Plan:**` lines -> repair brief: run `node "<axis_root>/.axis/axis.mjs" set-status "<linked brief path>" PLANNED`, add `**Plan:** <plan filename>` directly under the `**Size:**` line beside existing `**Plan:**` lines.
     - Brief `**Status:**` is `PLANNED` and this plan's filename is absent from its `**Plan:**` lines -> add `**Plan:** <plan filename>` directly under the `**Size:**` line alongside existing `**Plan:**` lines, then continue.
     - This plan's filename is already present among the `**Plan:**` lines -> continue without editing the brief.
     - Brief `**Status:**` is `DONE` -> do not edit the brief and do not set `READY`: keep `**Status:** DRAFT` and report the terminal brief.
     - Brief status is any other value -> do not edit the brief and do not set `READY`: keep `**Status:** DRAFT` and report the brief mismatch.
   - Only after the brief is `PLANNED` naming this plan **and the subagent's inspection record is present** (or inline record) may `**Status:** READY` be set; if the record is absent, keep `**Status:** DRAFT` and report `RESOLVE INCOMPLETE`.
     - Inline audits also require the adversarial section above; absent or short -> RESOLVE INCOMPLETE, keep DRAFT.
   - Then run `node "<axis_root>/.axis/axis.mjs" set-status "<selected plan path>" READY`.
   - When unresolved questions remain, follow step 4 and do not hand off.
   - Otherwise, print a concise 3-5 bullet changelog of what was fixed.
   - `auto-continue=on` + plan `**Size:** M` -> load `ax-code` per ../ax-init/shared.md §Skill loading in this chat without asking (`Preference applied: auto-continue=on`).
   - At `ask` (stored auto-continue != on + Size M ask branches only), add `Continue and remember auto-continue` (not `(Recommended)`) only if host cap allows (4->5); host-adaptive cap, never exceed; else always-wording saves `auto-continue=on` (`Preference saved: <key>=<value>`).
   - Otherwise (pref≠on), if the plan `**Size:** M`, ask via the native question tool: *"Plan is `READY` at `<selected_plan_path>`. Continue with `ax-code` in this chat?"* (Options: `Continue with ax-code in this chat (Recommended)`, `Start fresh chat & run ax-code`, `Audit again`, `Stop here`).
   - Otherwise (Size L, or missing/unrecognized): `auto-continue=on` -> print `auto-continue ignored for fresh-chat handoff` only when stored on, then ask below.
   - Otherwise (non-M), ask via the native question tool: *"Plan is `READY` at `<selected_plan_path>`. Start a fresh chat for `ax-code`?"* (Options: `Start fresh chat & run ax-code (Recommended)`, `Continue with ax-code in this chat`, `Audit again`, `Stop here`).
   - On `Continue with ax-code in this chat`, load `ax-code` per ../ax-init/shared.md §Skill loading and continue in this same chat; never ask the user to re-run a command.
   - On `Start fresh chat & run ax-code`, tell the user to open a new chat and run `ax-code` there, print the handoff block (bare `/ax-code` on its own line, then `<selected_plan_path>` on the next line), then end.
   - Hosts without slash commands: steps (1)-(3) run in-chat; step (4) prints "open a new chat, load skill ax-code via the chain in ../ax-init/shared.md §Skill loading, then give `<selected_plan_path>`" (explicit selection).
   - On `Audit again`, return to step 2 inline (no new subagent; devil's-advocate record mandatory); on `Stop here`, end.
   - Use actual resolved `<work_dir>` path.
