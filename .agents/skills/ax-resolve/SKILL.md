---
name: ax-resolve
description: Audit a draft plan, resolve gaps, mark READY. Use when checking readiness. Do NOT use when no DRAFT or READY plan exists (ax-plan; BLOCKED_READY_PLAN/STALE_READY_PLAN/UNREADABLE_ENTRY repair-only excepted), it is READY_FOR_REVIEW (ax-review), or IN_PROGRESS or DONE (ax-code, ax-review).
---

# Skill: ax-resolve (Plan Inspection & Resolution)
- Stage precedence: active skill supersedes same-chat earlier-stage rules; its gates expire when the next skill loads. Safety stops of the active skill always apply.

## Locate AXIS
- Locate per `../ax-init/shared.md` §Locate; when shared.md is missing/unreadable or §Locate absent: warn and use compact fallback.
- Fallback warn strings: `shared.md missing; using compact fallback`; `shared.md §Locate absent; using compact fallback`.
- Compact fallback: collect `.axis/context.md` in cwd, ancestors, child repos; 1 -> `<axis_root>`; multiple -> ask exact path nearest `(Recommended)`; 0 -> load `ax-init` (§Skill loading); read Preferences; stored Preferences apply unasked (announce); cancel -> stop, modify no files.
- Compact fallback rules: ADR/glossary via CLI (uncertain -> ADR Index lines only, full-read only clearly matching, none matching -> proceed, stale -> rebuild, malformed -> all).
- Compact links: `Work Dir:` preserve; Brief/Plan links are filenames only in `<work_dir>` root; locate/select/adr/glossary/adr-refresh/risk-paths/detail command absent -> stop per §Sync gate.
- After any verbatim stop report (reason/route/warn), add exactly one plain-language sentence: what happened + next action. The verbatim text stays byte-unchanged and comes first.

## Objective
- Detail: references/detail.md §Objective — read on first need this stage via `node "<canonical>" detail "<SKILL_DIR>/references/detail.md" "Objective"`; missing/unreadable -> warn detail.md missing; using compact rules (heading-not-found stops).

## Artifact Identity
- Detail: references/detail.md §Artifact Identity — read on first need this stage via `node "<canonical>" detail "<SKILL_DIR>/references/detail.md" "Artifact Identity"`; missing/unreadable -> warn detail.md missing; using compact rules (heading-not-found stops).
- Selection skeleton: shared §Artifact writing ### Selection; specifics below.
- `ask` -> ask `pool` paths (include `None—provide an exact path (Recommended)`).
- `stop` -> report `reason`/`explicitError` + `route` verbatim (follow `route`).
- `eligible:false`: report `reason` verbatim, never offer (except repair-only admission below).
- `action:admitted-repair-only`:
  explicit `BLOCKED_READY_PLAN` -> admitted repair-only (Depends-On repair per Hard Gates);
  explicit `STALE_READY_PLAN` next starts with `/ax-resolve` -> admitted repair-only (step 5 candidate search);
  explicit `UNREADABLE_ENTRY` -> admitted repair-only (detail UNREADABLE_ENTRY branch);
- Resolvable plans = `pool` paths (`DRAFT_PLAN` `eligible:true`).
- `action:route`:
  explicit `STALE_READY_PLAN` next starts with `/ax-grill` -> stop, direct to `/ax-grill`;
  `route:/ax-review` (`READY_FOR_REVIEW` → `/ax-review`) -> stop+report `/ax-review`, never offer `/ax-plan`;
  `route:/ax-plan` -> direct `/ax-plan`;
  `route:repair-only` -> list `repair[]` exact paths, ask explicit pick via native question tool (Recommended pick = first repair path), then admitted-repair-only flow for the picked record.
- Cancel/unresolved -> stop, modify no files.

## Hard Gates
- Detail: references/detail.md §Hard Gates — read on first need this stage via `node "<canonical>" detail "<SKILL_DIR>/references/detail.md" "Hard Gates"`; missing/unreadable -> warn detail.md missing; using compact rules (heading-not-found stops).
- ALWAYS ask user questions per ../ax-init/shared.md §Skill loading (except stored preferences; handoff `auto-continue=on` loads `ax-code` unasked on same-chat-Recommended handoffs only).
- Sync gate: `../ax-init/shared.md` §Sync gate; shared.md missing/unreadable/§Sync gate absent -> warn `shared.md missing; using embedded sync gate`.
- Compact sync fallback: `<canonical>` = first candidate for `<file>` (degrade: sibling, project .agents, global .agents; full order in shared §Sync gate); run `node "<canonical>" sync --diff "<axis_root>/.axis/axis.mjs" "<canonical>"`.
- Compact sync fallback rules: drift prompt: Update axis.mjs (Recommended), Show diff, Keep existing; update -> `Preference applied: axis-sync=update`; remember via always-wording -> `Preference saved: <key>=<value>`; keep/unanswered -> local copy; update error -> stop, report path/error.
- Script missing -> ../ax-init/shared.md §Sync gate.
- ALWAYS DELEGATE the step 2 audit inspection — Codebase Reality spot-checks of referenced paths/symbols, File Map vs repository, ADR/context consistency, scan holes, step completeness — to a subagent (when a subagent tool exists), regardless of plan size. Prompt per §Subagent sessions contract.
  - Spawn the audit subagent fresh per brief; never reuse an inventory/execution session for audit. Retry once may reuse that audit session; Audit again inline exception stays.
  - Fan-out: split step 2 audit into 2 fresh groups per brief — A zero-context + scope/AC; B codebase reality + tests/ADR/review bases.
  - Merge group findings + per-repo/source records into one mandatory inspection record; retry only a failed group (retry once may reuse its session); no parallel support -> run A then B sequentially.
  - Exception: Audit again re-audits run inline by the main agent; the devil's-advocate record rules below apply unchanged.
  - NEVER inspect inline as a substitute when a subagent tool exists, and NEVER waive step 2.
  - Instruct the subagent to return only concrete gaps with `file:line`/plan section plus an inspection record listing each check performed, its result, and any failed command (exact command, exit status, error). Caveman-style per shared §Subagent sessions.
  - Follow-up read/search/verification tasks (codebase exploration, symbol/call-site checks, verbose test/diff analysis) likewise go to a subagent (when a subagent tool exists).
  - NEVER set `READY` without that inspection record (subagent or inline).
    - After retry/fallback is declined (`Stop here`) -> keep `**Status:** DRAFT` and report `RESOLVE INCOMPLETE`.
    - Subagent error, timeout, or incomplete record -> retry once; still failing/incomplete -> ask `Fall back to inline adversarial audit (Recommended)`, `Stop here`. Inline fallback keeps the devil's-advocate rules below mandatory.
  - Host without a subagent tool -> audit inline yourself; inspection record remains mandatory; absent -> RESOLVE INCOMPLETE, keep DRAFT.
    - Adversarial audit: `../ax-init/shared.md` §Adversarial audit once; reuse in chain, never re-read; missing/unreadable/§Adversarial audit absent -> fallback+warn `shared.md missing; using embedded audit core`.
    - Fallback: devil's-advocate section mandatory; counted lines file:line+outcome; >=2 challenges from >=2 categories; missing/short -> RESOLVE INCOMPLETE, keep DRAFT.
- Session reuse per ../ax-init/shared.md §Subagent sessions (missing/unreadable/§ absent -> rule unavailable; spawn fresh each time).

## Workflow
- Detail: references/detail.md §Workflow — read on first need this stage via `node "<canonical>" detail "<SKILL_DIR>/references/detail.md" "Workflow"`; missing/unreadable -> warn detail.md missing; using compact rules (heading-not-found stops).

## Compact Rules
- Objective: audit the DRAFT plan (or re-audit a READY plan) as a zero-context implementer, patch gaps, and set READY.
- Steps: select/pair plan and brief; spawn fresh audit groups per brief (2 groups, merged record); check zero-context, scope/AC, codebase reality, tests/ADR/review bases; patch objective gaps; escalate trade-offs; verify brief link; set READY; handoff.
- Gates: no implementation code; never READY with critical ambiguity; no inline audit when a subagent tool exists; mandatory inspection record; keep DRAFT on incomplete; Audit again stays inline.
- UNREADABLE_ENTRY -> report reason verbatim, instruct manual removal of duplicate Status lines, agent edits no file content, rerun discover/select.
- route:repair-only -> list repair paths, ask explicit pick, then admitted-repair-only flow for the picked record (STALE: step 5 search; BLOCKED: Depends-On repair; UNREADABLE: manual Status fix, rerun discover/select).
- Missing/unreadable detail.md -> warn `detail.md missing; using compact rules` and continue (heading-not-found stops).
