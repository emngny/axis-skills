---
name: ax-review
description: Review changes against plan and brief. Use when asked to review, audit, or check changes. Do NOT use when plan is DRAFT (ax-resolve) or nothing else is READY_FOR_REVIEW (zero-pool routes follow select record `next`); a READY plan is inspection-only (ax-review).
---

# Skill: ax-review (Diff & Plan Audit)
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
- Detail: references/detail.md §Objective — read on first need this stage; missing -> stop, report absolute path <skills_dir>/ax-review/references/detail.md.

## Artifact Identity
- Detail: references/detail.md §Artifact Identity — read on first need this stage; missing -> stop, report absolute path <skills_dir>/ax-review/references/detail.md.
- Selection: run `node "<canonical>" select --json ax-review "<work_dir>" [explicit]` once; nonzero/absent -> stop per §Sync gate (report command+stderr).
- `action`: `auto-select` -> announce `Auto-selected only candidate: <exact path>`; `ask` -> ask `pool` paths (`None—provide an exact path (Recommended)`);
  `proceed` -> explicit accepted (`reason:'inspection-mode'` -> READY inspection below); `stop` -> report `reason`/`explicitError` + `route` verbatim.
- Explicit path missing/outside -> stop, report; never candidate-listing fallback (ADR-0006). Filename unmatched -> stop, report name and `no matching entry`; `eligible:false` -> report `reason` verbatim, never offer.
- Review pool = `pool` (`READY_FOR_REVIEW_PLAN`/`READY_FOR_REVIEW_S_BRIEF`); present paths.
- An explicit LOCKED S brief -> stop, route to `/ax-code`.
- For an explicit selection: explicit READY_FOR_REVIEW S brief missing ## Implementation Steps -> stop, report exact path and missing section, route to `/ax-grill` (no status change); invalid selection -> stop, report exact path.
- Explicit READY plan (`READY_PLAN`) -> inspection mode: audit diff+brief, no status change/DONE/archive/fix-loop; `READY_FOR_REVIEW` stays pool.
- Non-reviewable explicit -> route by kind/status to owner, stop.
- `action:route`: `route:review-zero-pool` -> specific records first: `READY_FOR_REVIEW_S_BRIEF_MISSING_STEPS` -> `/ax-grill <name>`; `BLOCKED_READY_PLAN` -> stop+reason verbatim; else plan/status/IN_PROGRESS-brief -> list exact paths with kinds, follow its `next` verbatim (next-tier order).
- Only brief-kind records remain -> follow first brief record's `next` verbatim (`PLANNED_BRIEF`/`LOCKED_BRIEF` -> `/ax-plan`, `LOCKED_S_BRIEF` -> `/ax-code`); `recovery[]` empty -> `/ax-grill`.

## Hard Gates
- Detail: references/detail.md §Hard Gates — read on first need this stage; missing -> stop, report absolute path <skills_dir>/ax-review/references/detail.md.
| Condition | Outcome |
| :--- | :--- |
| Round 1 plan | DELEGATE step 3 to a subagent; never inline or waive |
| Round 1 S brief (`READY_FOR_REVIEW_S_BRIEF`) | Main agent may inspect inline (subagent optional); devil's-advocate record mandatory (below) |
| Fix-loop re-review, Plan L round 2 | DELEGATE step 3 to a subagent |
| Other fix-loop re-reviews (Plan M/S any round, Plan L round >=3) | Main agent inspects inline; devil's-advocate record mandatory |
- Spawn every inspection subagent fresh per brief (round 1 and delegated fix-loop re-reviews); never reuse an inventory/execution session for inspection. Retry once may reuse that inspection session; fix-loop inline exceptions stay.
- Review round = count of '- Review round:' lines in selected plan ## Verification + 1 (absolute per plan; fix-attempt resets do not reset it); missing/unrecognized plan Size treated as L.
- Subagent returns `file:line` findings + per-repo/source record (result; failed: command, exit, error).
- Subagent gets brief path; ## Test Waiver reason present -> missing-tests unreported
- Follow-up read/search/verify tasks (call-site, test coverage) -> subagent (when a subagent tool exists).
- Session reuse per ../ax-init/shared.md §Subagent sessions (missing/unreadable/§ absent -> rule unavailable; spawn fresh each time).
- No `PASSED`/`DONE` without that inspection record (subagent or inline); retry/fallback declined (`Stop here`) -> `REVIEW INCOMPLETE`.
  - Subagent error, timeout, incomplete record -> retry once; still failing/incomplete -> ask `Fall back to inline adversarial audit (Recommended)`, `Stop here`; inline fallback keeps devil's-advocate rules below mandatory.
- Host without a subagent tool -> inspect inline yourself; record mandatory; absent -> REVIEW INCOMPLETE.
  - Adversarial audit: `../ax-init/shared.md` §Adversarial audit once; reuse in chain, never re-read; missing/unreadable/§Adversarial audit absent -> fallback+warn `shared.md missing; using embedded audit core`.
  - Fallback: devil's-advocate section mandatory; counted lines file:line+outcome; >=2 challenges from >=2 categories; missing/short -> REVIEW INCOMPLETE.
- ALWAYS ask user questions per ../ax-init/shared.md §Skill loading.
- Once per chat before `axis.mjs`: `node "<canonical>" sync --diff "<axis_root>/.axis/axis.mjs" "<canonical>"` (`<canonical>` = first existing candidate per `../ax-init/shared.md` §Sync gate).
  Sync gate contract: `../ax-init/shared.md` §Sync gate (read once per chat, reuse in chain, never re-read); missing/unreadable/§Sync gate absent -> fallback+warn `shared.md missing; using embedded sync gate`.
- Fallback: ask -> Update axis.mjs (Recommended), Show diff, Keep existing (diff: Update axis.mjs (Recommended) / Keep existing);
  update sibling verbatim (Preference applied: axis-sync=update; error -> stop, report path/error); keep/unanswered local copy; remember only via always-wording (Preference saved: <key>=<value>).
- Script missing -> ../ax-init/shared.md §Sync gate.

## Workflow
- Detail: references/detail.md §Workflow — read on first need this stage; missing -> stop, report absolute path <skills_dir>/ax-review/references/detail.md.
