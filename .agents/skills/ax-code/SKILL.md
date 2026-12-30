---
name: ax-code
description: Implement a READY plan or S brief with tests. Use when asked to execute a plan or code. Do NOT use when plan is DRAFT (ax-resolve) or absent (ax-plan; LOCKED S briefs excepted) or READY_FOR_REVIEW or DONE (ax-review).
---

# Skill: ax-code (Strict Plan Execution)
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
- Detail: references/detail.md §Hard Gates — read on first need this stage; missing -> warn detail.md missing; using compact rules.
- DELEGATE token-heavy read/search/verify tasks (verbose test/lint/build logs, call-site checks) to subagent if host supports it; returns failing names + root causes. Caveman-style per shared §Subagent sessions.
- Session reuse per ../ax-init/shared.md §Subagent sessions (missing/unreadable/§ absent -> rule unavailable; spawn fresh each time).
- ALWAYS ask user questions per ../ax-init/shared.md §Skill loading.
- Sync gate: `../ax-init/shared.md` §Sync gate; shared.md missing/unreadable/§Sync gate absent -> warn `shared.md missing; using embedded sync gate`.
- Compact sync fallback: `<canonical>` = first existing candidate per `<file>` (`../ax-init/<file>`, `<axis_root>/.agents/skills/ax-init/<file>`, `~/.agents/skills/ax-init/<file>`); run `node "<canonical>" sync --diff "<axis_root>/.axis/axis.mjs" "<canonical>"`.
- Drift prompt: Update axis.mjs (Recommended), Show diff, Keep existing; update -> `Preference applied: axis-sync=update`; remember via always-wording -> `Preference saved: <key>=<value>`; keep/unanswered -> local copy; update error -> stop, report path/error.
- Update notice (boundary; once per chat per `<axisRoot>`; `update-notice-issued`; `axis-update` absent=ask, `off` silent): run `node "<canonical>" doctor --check-upstream --json "<axisRoot>"`; exit 2/doctor fail -> none; auto-continue never approves; ask if warn, not dismissed/snoozed:
  `Update now (Recommended)`, `Remind later`, `Never for this version`; snooze=now+14d; Never -> dismissedVersion=upstreamVersion; Update -> show `npx skills update --source emngny/axis-skills -p|-g`, run; fail -> report, no sync/rerun, no write; ok -> sync, rerun doctor, dismiss; next skill load.
- Script missing -> ../ax-init/shared.md §Sync gate.

## Workflow
- Detail: references/detail.md §Workflow — read on first need this stage; missing -> warn detail.md missing; using compact rules.

## Compact Rules
- Objective: implement the selected READY plan or S brief exactly, including tests and verification.
- Steps: select; run check-deps and verify READY/marker; set IN_PROGRESS --marker-ready; reuse baseline; execute Atomic Steps in order; run verification commands; cap fixes at 3; set READY_FOR_REVIEW; report and handoff.
- S brief Steps: set-status "<selected brief path>" IN_PROGRESS before edits; READY_FOR_REVIEW on pass; fix-first -> IN_PROGRESS before fix edit; READY_FOR_REVIEW stop/fail -> IN_PROGRESS recovery prompt.
- Gates: no scope creep, branches, or commits during implementation; never mark DONE; stop on blocker or contradiction; unit tests or Test Waiver required; S bounds trigger partial-code stop.
- Missing detail.md -> warn `detail.md missing; using compact rules` and continue.
