---
name: ax-resolve
description: Audit a draft plan, resolve gaps, mark READY. Use when asked to check a draft or verify readiness. Do NOT use when no DRAFT or READY plan exists (ax-plan; BLOCKED/STALE repair-only excepted), it is READY_FOR_REVIEW (ax-review), or IN_PROGRESS or DONE (ax-code, ax-review).
---

# Skill: ax-resolve (Plan Audit & Resolution)
- Stage precedence: active skill supersedes same-chat earlier-stage rules; its gates expire when the next skill loads. Safety stops of the active skill always apply.

## Locate AXIS
- Shared Locate: ../ax-init/shared.md §Locate; missing/unreadable -> warn shared.md missing; using mini-Locate; §Locate absent -> warn shared.md §Locate absent; using mini-Locate; locate/select/adr/glossary absent -> stop per §Sync gate.

### Mini-Locate (shared.md missing only; never when locate/select/adr/glossary command absent)
- Collect `.axis/context.md` matches cwd, ancestors to root, child repos; uniq; 0-> load `ax-init` (§Skill loading): host skill tool/equivalent else read installed `ax-init/SKILL.md` in project `.agents/skills/` then `~/.agents/skills/`
- 1 match -> `<axis_root>`. Multiple -> ask exact path, nearest `(Recommended)` (self, ancestors upward, children)
- In-chat reuse; cancel -> stop, modify no files
- Preferences: read `## Preferences` in `.axis/context.md`; stored applies unasked (announce); absent/unknown -> ask
- ADR/glossary via CLI (adr/glossary --json; uncertain->all ADRs, stale->rebuild, malformed->all).
- In memory only here; ax-init creates at init; grill/code may create if absent + append; no rewrite
- Brief/Plan links are filenames only in `<work_dir>` root
- `Work Dir:` preserve

## Objective
- Detail: references/detail.md §Objective — read on first need this stage; missing -> stop, report absolute path <skills_dir>/ax-resolve/references/detail.md.

## Artifact Identity
- Detail: references/detail.md §Artifact Identity — read on first need this stage; missing -> stop, report absolute path <skills_dir>/ax-resolve/references/detail.md.
- Plan selection: run `node "<canonical>" select --json ax-resolve "<work_dir>" [explicit]` once; nonzero/absent -> stop per §Sync gate (report command+stderr).
- `action`: `auto-select` -> announce `Auto-selected only candidate: <exact path>`; `ask` -> ask `pool` paths (include `None—provide an exact path (Recommended)`); `proceed` -> explicit accepted; `stop` -> report `reason`/`explicitError` + `route` verbatim (follow `route`).
- Explicit path missing/outside `<work_dir>` -> stop, report it; never candidate-listing fallback (ADR-0006). Explicit filename unmatched -> stop, report name and `no matching entry`;
  record `eligible:false` -> report `reason` verbatim, never offer (except repair-only admission below).
- `action:admitted-repair-only`:
  explicit `BLOCKED_READY_PLAN` -> admitted repair-only (Depends-On repair per Hard Gates);
  explicit `STALE_READY_PLAN` next starts with `/ax-resolve` -> admitted repair-only (step 5 candidate search);
  all other `eligible:false` -> report `reason` verbatim, never offer.
- Resolvable plans = `pool` paths (`DRAFT_PLAN` `eligible:true`).
- `action:route`:
  explicit `STALE_READY_PLAN` next starts with `/ax-grill` -> stop, direct to `/ax-grill`;
  `route:/ax-review` (`READY_FOR_REVIEW` → `/ax-review`) -> stop+report `/ax-review`, never offer `/ax-plan`;
  `route:/ax-plan` -> direct `/ax-plan`.
- Cancel/unresolved -> stop, modify no files.

## Hard Gates
- Detail: references/detail.md §Hard Gates — read on first need this stage; missing -> stop, report absolute path <skills_dir>/ax-resolve/references/detail.md.
- ALWAYS ask user questions per ../ax-init/shared.md §Skill loading (except stored preferences; handoff `auto-continue=on` loads `ax-code` unasked on same-chat-Recommended handoffs only).
- Once per chat before `axis.mjs`: `node "<canonical>" sync --diff "<axis_root>/.axis/axis.mjs" "<canonical>"` (`<canonical>` = first existing candidate per `../ax-init/shared.md` §Sync gate).
  Sync gate contract: `../ax-init/shared.md` §Sync gate (read once per chat, reuse in chain, never re-read); missing/unreadable/§Sync gate absent -> fallback+warn `shared.md missing; using embedded sync gate`.
- Fallback: ask -> Update axis.mjs (Recommended), Show diff, Keep existing (diff: Update axis.mjs (Recommended) / Keep existing);
  update sibling verbatim (Preference applied: axis-sync=update; error -> stop, report path/error); keep/unanswered local copy; remember only via always-wording (Preference saved: <key>=<value>).
- Script missing -> ../ax-init/shared.md §Sync gate.
- ALWAYS DELEGATE the step 2 audit inspection — Codebase Reality spot-checks of referenced paths/symbols, File Map vs repository, ADR/context consistency, scan holes, step completeness — to a subagent (when a subagent tool exists), regardless of plan size.
  - Spawn the audit subagent fresh per brief; never reuse an inventory/execution session for audit. Retry once may reuse that audit session; Audit again inline exception stays.
  - Exception: Audit again re-audits run inline by the main agent; the devil's-advocate record rules below apply unchanged.
  - NEVER inspect inline as a substitute when a subagent tool exists, and NEVER waive step 2.
  - Instruct the subagent to return only concrete gaps with `file:line`/plan section plus an inspection record listing each check performed, its result, and any failed command (exact command, exit status, error).
  - Follow-up read/search/verification tasks (codebase exploration, symbol/call-site checks, verbose test/diff analysis) likewise go to a subagent (when a subagent tool exists).
  - NEVER set `READY` without that inspection record (subagent or inline).
    - After retry/fallback is declined (`Stop here`) -> keep `**Status:** DRAFT` and report `RESOLVE INCOMPLETE`.
    - Subagent error, timeout, or incomplete record -> retry once; still failing/incomplete -> ask `Fall back to inline adversarial audit (Recommended)`, `Stop here`. Inline fallback keeps the devil's-advocate rules below mandatory.
  - Host without a subagent tool -> audit inline yourself; inspection record remains mandatory; absent -> RESOLVE INCOMPLETE, keep DRAFT.
    - Adversarial audit: `../ax-init/shared.md` §Adversarial audit once; reuse in chain, never re-read; missing/unreadable/§Adversarial audit absent -> fallback+warn `shared.md missing; using embedded audit core`.
    - Fallback: devil's-advocate section mandatory; counted lines file:line+outcome; >=2 challenges from >=2 categories; missing/short -> RESOLVE INCOMPLETE, keep DRAFT.
- Session reuse per ../ax-init/shared.md §Subagent sessions (missing/unreadable/§ absent -> rule unavailable; spawn fresh each time).

## Workflow
- Detail: references/detail.md §Workflow — read on first need this stage; missing -> stop, report absolute path <skills_dir>/ax-resolve/references/detail.md.
