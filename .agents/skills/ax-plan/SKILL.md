---
name: ax-plan
description: Turn an approved brief into a self-contained execution plan. Use when asked to plan, spec, or break down approved work. Do NOT use when no eligible brief exists (ax-grill if none exist) or its plan is DRAFT (ax-resolve), except PLANNED sub-plans stay plan work (ax-plan).
---

# Skill: ax-plan (Zero-Context Technical Spec)
- Stage precedence: active skill supersedes same-chat earlier-stage rules; its gates expire when the next skill loads. Safety stops of the active skill always apply.

## Locate AXIS
- Locate per `../ax-init/shared.md` §Locate; when shared.md is missing/unreadable or §Locate absent: warn and use compact fallback.
- Fallback warn strings: `shared.md missing; using compact fallback`; `shared.md §Locate absent; using compact fallback`.
- Compact fallback: collect `.axis/context.md` in cwd, ancestors, child repos; 1 -> `<axis_root>`; multiple -> ask exact path nearest `(Recommended)`; 0 -> load `ax-init` (§Skill loading); read Preferences; cancel -> stop, modify no files.
- Compact fallback rules: stored Preferences apply unasked (announce); ADR/glossary via CLI (uncertain -> all ADRs, stale -> rebuild, malformed -> all).
- Compact links: `Work Dir:` preserve; Brief/Plan links are filenames only in `<work_dir>` root; locate/select/adr/glossary/adr-refresh/risk-paths command absent -> stop per §Sync gate.
- After any verbatim stop report (reason/route/warn), add exactly one plain-language sentence: what happened + next action. The verbatim text stays byte-unchanged and comes first.

## Objective
- Detail: references/detail.md §Objective — read on first need this stage; missing -> warn detail.md missing; using compact rules.

## Artifact Identity
- Detail: references/detail.md §Artifact Identity — read on first need this stage; missing -> warn detail.md missing; using compact rules.
- Brief selection: run `node "<canonical>" select --json ax-plan "<work_dir>" [explicit]` once; nonzero/absent -> stop per §Sync gate (report command+stderr).
- `[explicit]`: bare filename or relative path inside `<work_dir>`, absolute path, or cwd-relative path inside `<work_dir>`; prefer locate's absolute `<work_dir>`.
- `action`: `auto-select` -> announce `Auto-selected only candidate: <exact path>`; `ask` -> ask `pool` paths names-only, cancel -> stop; `proceed` -> explicit accepted; `stop` -> report `reason`/`explicitError` + `route` verbatim.
- Explicit path missing/outside `<work_dir>` -> stop, report it; never candidate-listing fallback (ADR-0006). Explicit filename unmatched -> stop, report name and `no matching entry`;
  record `PLANNED_BRIEF` `eligible:true` -> explicit selection proceeds to gain missing sub-plans;
  record `eligible:false` -> report `reason` verbatim, never offer.
- Plannable briefs = `LOCKED_BRIEF` records in `pool`; `proceed`/`auto-select` picks one.
- `action:route`: `route:list-planned` -> `planned[]` empty -> direct `/ax-grill`; non-empty -> list each linked `**Plan:**` path, direct to its next step (status read from linked Plan file); entry without `**Plan:**` -> list brief path, note unlinked, direct to explicit `/ax-plan`.

## Hard Gates
- Detail: references/detail.md §Hard Gates — read on first need this stage; missing -> warn detail.md missing; using compact rules.
- ALWAYS ask user questions per ../ax-init/shared.md §Skill loading.
- DELEGATE token-heavy read/search/verification tasks (codebase exploration, symbol/call-site checks, verbose test/diff analysis) to subagent if host supports it; subagent returns only concise summary (file paths, symbols, findings). Caveman-style per shared §Subagent sessions.
- Session reuse per ../ax-init/shared.md §Subagent sessions (missing/unreadable/§ absent -> rule unavailable; spawn fresh each time).
- Sync gate: `../ax-init/shared.md` §Sync gate; shared.md missing/unreadable/§Sync gate absent -> warn `shared.md missing; using embedded sync gate`.
- Compact sync fallback: `<canonical>` = first existing candidate per `<file>` (`../ax-init/<file>`, `<axis_root>/.agents/skills/ax-init/<file>`, `~/.agents/skills/ax-init/<file>`); run `node "<canonical>" sync --diff "<axis_root>/.axis/axis.mjs" "<canonical>"`.
- Drift prompt: Update axis.mjs (Recommended), Show diff, Keep existing; update -> `Preference applied: axis-sync=update`; remember via always-wording -> `Preference saved: <key>=<value>`; keep/unanswered -> local copy; update error -> stop, report path/error.
- Update notice (boundary; once per chat per `<axisRoot>`; `update-notice-issued`; `axis-update` absent=ask, `off` silent): run `node "<canonical>" doctor --check-upstream --json "<axisRoot>"`; exit 2/doctor fail -> none; auto-continue never approves; ask if warn, not dismissed/snoozed:
  `Update now (Recommended)`, `Remind later`, `Never for this version`; snooze=now+14d; Never -> dismissedVersion=upstreamVersion; Update -> show `npx skills update --source emngny/axis-skills -p|-g`, run; fail -> report, no sync/rerun, no write; ok -> sync, rerun doctor, dismiss; next skill load.
- Script missing -> ../ax-init/shared.md §Sync gate.

## Workflow
- Detail: references/detail.md §Workflow — read on first need this stage; missing -> warn detail.md missing; using compact rules.

## Output Template (`<selected_plan_path>`)
- Detail: references/detail.md §Output Template (`<selected_plan_path>`) — read on first need this stage; missing -> warn detail.md missing; using compact rules.

## Compact Rules
- Objective: produce a self-contained dated plan a zero-context developer executes without the brief.
- Steps: select brief; verify symbols/helpers; write contracts, error behavior, file map, repository bases, atomic steps (unit tests first); write DRAFT plan with `**Brief:**` and `**Size:**`; set brief PLANNED and add `**Plan:**` lines; handoff.
- Gates: no implementation code; exact paths, symbols, and commands; no vague directives; unit-test step unless waived; split compound changes; `**Context:**` <=2 sentences; preserve existing artifacts on resume; planned ADR -> File Map create + Atomic Steps ADR Index append.
- Budget: plan <=1800 words (soft; status flags over plan target).
- Missing detail.md -> warn `detail.md missing; using compact rules` and continue.
