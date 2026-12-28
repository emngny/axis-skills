---
name: ax-code
description: Implement a READY plan or S brief with tests. Use when asked to execute a plan or code. Do NOT use when plan is DRAFT (ax-resolve) or absent (ax-plan; LOCKED S briefs excepted) or READY_FOR_REVIEW or DONE (ax-review).
---

# Skill: ax-code (Strict Plan Execution)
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
- Detail: references/detail.md §Objective — read on first need this stage; missing -> stop, report absolute path <skills_dir>/ax-code/references/detail.md.

## Artifact Identity
- Detail: references/detail.md §Artifact Identity — read on first need this stage; missing -> stop, report absolute path <skills_dir>/ax-code/references/detail.md.
- Selection: run `node "<canonical>" select --json ax-code "<work_dir>" [explicit]` once; nonzero/absent -> stop per §Sync gate.
- `action`: `auto-select` -> announce `Auto-selected only candidate: <exact path>` (single `LOCKED_S_BRIEF` auto-selects like `READY_PLAN`); `ask` -> ask `pool` exact paths (+ `None—provide an exact path (Recommended)`);
  `proceed` -> explicit accepted; `stop` -> report `reason`/`explicitError` + `route` verbatim (follow `route`).
- `action:route`: BLOCKED -> `next` verbatim; `route:empty-records`/`route:recovery-only` -> branches below.
- Explicit path missing/outside -> stop, report; never candidate-listing fallback (ADR-0006). Filename unmatched -> stop, report name + `no matching entry`.
  `eligible:false` explicit -> stop, report `reason` verbatim, never offer; except code recovery kinds routed with `route:recovery-only` (explicit record feeds its detail branch).
- `recovery[]` feeds only `MARKERLESS_IN_PROGRESS`/`IN_PROGRESS_*_BRIEF` branches below (`needsGitCheck:true` -> branches below); `IN_PROGRESS_PLAN` own branch; explicit recovery record -> enter that kind's detail branch directly (path already selected).
- `route:recovery-only` -> detail Artifact Identity recovery branches in order (listing/recovery prompts and BLOCKED_READY_PLAN first, then IN_PROGRESS_PLAN resume prompt); explicit record present -> skip listing/which-path steps for that kind; action prompts unchanged.
- No records at all (select `route:empty-records`) -> dated brief candidates first; none -> `/ax-grill`; else `/ax-plan`; cancel -> stop, modify no files.

## Hard Gates
- Detail: references/detail.md §Hard Gates — read on first need this stage; missing -> stop, report absolute path <skills_dir>/ax-code/references/detail.md.
- DELEGATE token-heavy read/search/verify tasks (verbose test/lint/build logs, call-site checks) to subagent if host supports it; returns failing names + root causes.
- Session reuse per ../ax-init/shared.md §Subagent sessions (missing/unreadable/§ absent -> rule unavailable; spawn fresh each time).
- ALWAYS ask user questions per ../ax-init/shared.md §Skill loading.
- Once per chat before `axis.mjs`: `node "<canonical>" sync --diff "<axis_root>/.axis/axis.mjs" "<canonical>"` (`<canonical>` = first existing candidate per `../ax-init/shared.md` §Sync gate).
  Sync gate contract: `../ax-init/shared.md` §Sync gate (read once per chat, reuse in chain, never re-read); missing/unreadable/§Sync gate absent -> fallback+warn `shared.md missing; using embedded sync gate`.
- Fallback: ask -> Update axis.mjs (Recommended), Show diff, Keep existing (diff: Update axis.mjs (Recommended) / Keep existing);
  update sibling verbatim (Preference applied: axis-sync=update; error -> stop, report path/error); keep/unanswered local copy; remember only via always-wording (Preference saved: <key>=<value>).
- Script missing -> ../ax-init/shared.md §Sync gate.

## Workflow
- Detail: references/detail.md §Workflow — read on first need this stage; missing -> stop, report absolute path <skills_dir>/ax-code/references/detail.md.
