---
name: ax-plan
description: Turn an approved brief into a self-contained execution plan. Use when asked to plan, spec, or break down approved work. Do NOT use when no eligible brief exists (ax-grill if none exist) or its plan is DRAFT (ax-resolve), except PLANNED sub-plans stay plan work (ax-plan).
---

# Skill: ax-plan (Zero-Context Technical Spec)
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
- Detail: references/detail.md §Objective — read on first need this stage; missing -> stop, report absolute path <skills_dir>/ax-plan/references/detail.md.

## Artifact Identity
- Detail: references/detail.md §Artifact Identity — read on first need this stage; missing -> stop, report absolute path <skills_dir>/ax-plan/references/detail.md.
- Brief selection: run `node "<canonical>" select --json ax-plan "<work_dir>" [explicit]` once; nonzero/absent -> stop per §Sync gate (report command+stderr).
- `action`: `auto-select` -> announce `Auto-selected only candidate: <exact path>`; `ask` -> ask `pool` paths names-only, cancel -> stop; `proceed` -> explicit accepted; `stop` -> report `reason`/`explicitError` + `route` verbatim.
- Explicit path missing/outside `<work_dir>` -> stop, report it; never candidate-listing fallback (ADR-0006). Explicit filename unmatched -> stop, report name and `no matching entry`;
  record `PLANNED_BRIEF` `eligible:true` -> explicit selection proceeds to gain missing sub-plans;
  record `eligible:false` -> report `reason` verbatim, never offer.
- An explicit `PLANNED` brief may gain missing sub-plans.
- Plannable briefs = `LOCKED_BRIEF` records in `pool`; `proceed`/`auto-select` picks one.
- `action:route`: `route:list-planned` -> `planned[]` empty -> direct `/ax-grill`; non-empty -> list each linked `**Plan:**` path, direct to its next step (status read from linked Plan file); entry without `**Plan:**` -> list brief path, note unlinked, direct to explicit `/ax-plan`.

## Hard Gates
- Detail: references/detail.md §Hard Gates — read on first need this stage; missing -> stop, report absolute path <skills_dir>/ax-plan/references/detail.md.
- ALWAYS ask user questions per ../ax-init/shared.md §Skill loading.
- DELEGATE token-heavy read/search/verification tasks (codebase exploration, symbol/call-site checks, verbose test/diff analysis) to subagent if host supports it; subagent returns only concise summary (file paths, symbols, findings).
- Session reuse per ../ax-init/shared.md §Subagent sessions (missing/unreadable/§ absent -> rule unavailable; spawn fresh each time).

## Workflow
- Detail: references/detail.md §Workflow — read on first need this stage; missing -> stop, report absolute path <skills_dir>/ax-plan/references/detail.md.
     - Once per chat before `axis.mjs`: `node "<canonical>" sync --diff "<axis_root>/.axis/axis.mjs" "<canonical>"` (`<canonical>` = first existing candidate per `../ax-init/shared.md` §Sync gate).
       Sync gate contract: `../ax-init/shared.md` §Sync gate (read once per chat, reuse in chain, never re-read); missing/unreadable/§Sync gate absent -> fallback+warn `shared.md missing; using embedded sync gate`.
     - Fallback: ask -> Update axis.mjs (Recommended), Show diff, Keep existing (diff: Update axis.mjs (Recommended) / Keep existing);
       update sibling verbatim (Preference applied: axis-sync=update; error -> stop, report path/error); keep/unanswered local copy; remember only via always-wording (Preference saved: <key>=<value>).
   - Script missing -> ../ax-init/shared.md §Sync gate.

## Output Template (`<selected_plan_path>`)
- Detail: references/detail.md §Output Template (`<selected_plan_path>`) — read on first need this stage; missing -> stop, report absolute path <skills_dir>/ax-plan/references/detail.md.
