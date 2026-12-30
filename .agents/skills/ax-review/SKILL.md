---
name: ax-review
description: Review changes against plan and brief. Use when asked to review, audit, or check changes. Do NOT use when plan is DRAFT (ax-resolve) or nothing else is READY_FOR_REVIEW (zero-pool routes follow select record `next`); a READY plan is inspection-only (ax-review).
---

# Skill: ax-review (Diff & Plan Audit)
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
- Detail: references/detail.md §Hard Gates — read on first need this stage; missing -> warn detail.md missing; using compact rules.
| Condition | Outcome |
| :--- | :--- |
| Round 1 plan | DELEGATE step 3 to a subagent; never inline or waive |
| Round 1 S brief (`READY_FOR_REVIEW_S_BRIEF`) | Main agent may inspect inline (subagent optional); devil's-advocate record mandatory (below) |
| Fix-loop re-review, Plan L round 2 | DELEGATE step 3 to a subagent |
| Other fix-loop re-reviews (Plan M/S any round, Plan L round >=3) | Main agent inspects inline; devil's-advocate record mandatory |
- Spawn every inspection subagent fresh per brief (round 1 and delegated fix-loop re-reviews); never reuse an inventory/execution session for inspection. Retry once may reuse that inspection session; fix-loop inline exceptions stay.
- Round-1 plan fan-out: 3 fresh groups per brief — A plan fidelity + brief AC; B correctness + security/perf; C tests/naming + ADR/constraints; plus conditional group D security-focused when risk-paths matches review scope paths.
- Merge group findings + per-repo/source records into one mandatory inspection record; retry only a failed group; no parallel support -> run groups sequentially; group D follows the same merge/retry/sequential-fallback rules.
- Review round = count of '- Review round:' lines in selected plan ## Verification + 1 (absolute per plan; fix-attempt resets do not reset it); missing/unrecognized plan Size treated as L.
- Subagent returns `file:line` findings + per-repo/source record (result; failed: command, exit, error). Caveman-style per shared §Subagent sessions.
- Subagent gets brief path; ## Test Waiver reason other than exact `None` present -> missing-tests unreported; exact `None` -> missing tests stay reportable
- Follow-up read/search/verify tasks (call-site, test coverage) -> subagent (when a subagent tool exists).
- Session reuse per ../ax-init/shared.md §Subagent sessions (missing/unreadable/§ absent -> rule unavailable; spawn fresh each time).
- No `PASSED`/`DONE` without that inspection record (subagent or inline); retry/fallback declined (`Stop here`) -> `REVIEW INCOMPLETE`.
  - Subagent error, timeout, incomplete record -> retry once; still failing/incomplete -> ask `Fall back to inline adversarial audit (Recommended)`, `Stop here`; inline fallback keeps devil's-advocate rules below mandatory.
- Host without a subagent tool -> inspect inline yourself; record mandatory; absent -> REVIEW INCOMPLETE.
  - Adversarial audit: `../ax-init/shared.md` §Adversarial audit once; reuse in chain, never re-read; missing/unreadable/§Adversarial audit absent -> fallback+warn `shared.md missing; using embedded audit core`.
  - Fallback: devil's-advocate section mandatory; counted lines file:line+outcome; >=2 challenges from >=2 categories; missing/short -> REVIEW INCOMPLETE.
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
- Objective: audit changes against plan and brief, report actionable findings, and report PASSED and complete when eligible.
- Steps: select; compute round; verify base per repo; inspect committed/staged/unstaged/untracked separately; delegate round-1 plan to 3 fresh groups (+D on risk-paths match), L-round-2 to fresh subagent; audit 6 dimensions; report severity; append Review round; dry-run+complete; handoff/fix loop.
- Complete gate: complete only when prior status READY_FOR_REVIEW; else PASSED without DONE, route by status.
- Gates: no style or formatting noise; no code edits during review except approved handoff/context/learning-loop writes (detail); no PASSED/DONE without inspection record; CRITICAL never DONE; waive rules; commit and push guards apply.
- Learning loop: on PASSED/Finish review, scan current findings + last 10 archived Decisions rows; >=2 repeats -> max 2 approval-only glossary/ADR proposals (`learning-loop: ask|on|off`).
- Budget: review report <=500 words (soft).
- Missing detail.md -> warn `detail.md missing; using compact rules` and continue.
