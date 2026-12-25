---
name: ax-grill
description: Clarify task requirements and produce a brief. Use when user asks to grill, clarify, brainstorm, or scope a change before planning.
---

# Skill: ax-grill (Discovery & Interrogation)

## Locate AXIS
- Collect `.axis/context.md` matches: current folder, every ancestor to filesystem root, immediate child Git repos (`.git` file/dir); deduplicate.
- 1 match -> `<axis_root>`. Multiple -> ask exact path, mark nearest-to-current-folder `(Recommended)` (self, ancestors upward, children); wait.
- `<axis_root>` already resolved earlier in this chat and still present -> reuse it; do not re-ask.
  Question canceled or dismissed -> stop: no location selected, modify no files. Zero matches -> load `ax-init` via the `skill` tool and initialize.
- Preferences: read `## Preferences` in `.axis/context.md`; stored key applies unasked (announce); absent/unknown -> ask; remember-variant writes per ax-init.
- Read `<axis_root>/.axis/context.md` and `<axis_root>/.axis/GLOSSARY.md`.
- ADRs: use `## ADR Index` in `context.md` (1 line/ADR: path — title [keywords]); read matching ADRs in full (when relevance is uncertain, read it).
- Missing index -> generate it on this call in memory from `docs/adr/NNNN-*.md`. If index line count differs from file count -> refresh (add missing, drop stale) before selecting. Malformed/missing file -> fall back to reading all ADRs.
- In memory only here: only `ax-init` creates the section; `ax-grill` (when recording an ADR) and `ax-code` (when creating a planned ADR) append to it (creating if absent), never rewriting existing lines.
- `Work Dir:`: preserve value (absolute as-is, relative from `<axis_root>`, absent -> `<axis_root>/.axis/work`) as `<work_dir>`.
- Stored **Brief:**/**Plan:** links are filenames only inside `<work_dir>` root; date/topic and inside-`<work_dir>` checks unchanged.

## Objective
Eliminate all ambiguity before planning. Output a dated, topic-named brief under `<work_dir>`.

## Artifact Identity
- Brief identity:
  - Name each new brief `<work_dir>/01-YYYY-MM-DD-<topic>-brief.md`.
  - Use the local current date when creating it.
  - Derive `<topic>` from the final brief title as concise lowercase ASCII kebab-case (max 50 chars); transliterate Turkish characters (ç→c, ğ→g, ı→i, İ→i, ö→o, ş→s, ü→u).
  - These placeholders describe the pattern and are never written literally.
- Destination check:
  - Check the exact destination before writing, in both `<work_dir>` root and `<work_dir>/archive/<filename>`.
  - If `<work_dir>/archive/<filename>` exists -> treat it as a DONE brief: do not offer resume; continue with the distinct-topic path below, repeating the root+archive check for the recomputed destination.
  - If it exists, ask with the native question tool whether to resume that exact brief or start a distinct topic/identity; recommend starting a distinct job.
  - If the existing brief's `**Status:**` is DONE -> do not offer resume; say DONE briefs are terminal and continue with the distinct-topic path below.
  - Destination equals `<selected_brief_path>` carried from a step 6 `Revise brief` return in this session -> skip this check and rewrite that brief.
  - Carried-path rewrite counts as resume for `**Status:**`/`**Plan:**` preservation and demotion.
  - If resuming, preserve and continue its content rather than resetting it.
  - When resuming, preserve the brief's existing `**Status:**` and `**Plan:**` metadata; never downgrade `PLANNED` to `LOCKED`. (DONE never reaches resume per the rule above.)
  - Never overwrite another task or rename existing artifacts.
  - When starting distinct identity, get a distinct title/topic and recompute the destination; repeat the root+archive existence check before writing.

## Hard Gates
- NEVER write implementation code or an execution plan.
- NEVER ask questions already answered by the codebase or existing docs.
- NEVER proceed to `ax-plan` automatically; after writing the brief, continue only when the user selects the continue option in step 6, except stored `auto-continue=on`.
- NEVER append to GLOSSARY.md or create an ADR file without explicit user approval via the native question tool.
- NEVER write the brief while ANY ambiguity, unhandled edge case, or unconfirmed assumption remains (unless the user explicitly says "lock" or picks `Lock brief as-is`).
- ALWAYS ask user questions (including handoff) via the host's native question tool as multiple-choice options, with exactly one marked `(Recommended)`.
  - Fall back to plain text only if no such tool exists.
- DELEGATE token-heavy read/search/verification tasks (codebase exploration, symbol/call-site checks, verbose test/diff analysis) to a subagent if the host supports it.
  - Instruct the subagent to return only a concise summary (file paths, symbols, findings).
- One assertion per Acceptance Criteria item; split compound items.
- NEVER bury a branch outcome in a subordinate clause (`so`, `therefore`, `which means`).
  - Write each outcome on its own line: `condition -> outcome`.
- NEVER delete a condition, exception, or negation to shorten an item; split instead; each rule appears exactly once.

## Workflow
1. **Load Context:** Apply `Locate AXIS`. Ensure `<work_dir>` exists.
2. **Inspect Code:** Search only relevant modules, schemas, and entry points related to the user's request.
   - `grill-triage=S` -> apply `S short path` within S bounds (over S bounds -> triage asks below; stored S never auto-approves an exception); `grill-triage=M` -> apply M path within M bounds (over M bounds -> step 3 auto-L note, no ask); `grill-triage=L` -> full flow, skip triage asks.
   - Announce `Preference applied: grill-triage=<value>`. At `ask`, keep today's triage options; remember only via always-wording typed answer (`Preference saved: <key>=<value>` per ax-init; one-off writes nothing).
   - Size triage: if work meets S criteria (<=2 target files, <=4 implementation steps, zero critical ambiguity after inspection), ask via question tool `S short path (Recommended)`, `Full flow` before Interrogate.
   - If work exceeds the S bounds but is within M bounds (<=5 files and <=8 steps) with zero critical ambiguity, ask via question tool `M path (<=5 files, <=8 steps; plan+resolve in one chat) (Recommended)`, `S exception (skips ax-plan and ax-resolve)`, `Full flow` before Interrogate.
   - If work exceeds M bounds (>5 files or >8 steps) but zero critical ambiguity remains, ask via question tool `Full flow (Recommended)`, `S exception (skips ax-plan and ax-resolve)` before Interrogate; user approval makes S valid despite the numbers.
   - Never offer S, M path, or S exception while critical ambiguity remains.
   - Critical ambiguity: an unclear data schema, API contract, auth/security boundary, or hard-to-reverse architectural decision.
3. **Interrogate (Loop Until Clear):** Surface hidden coupling, contradictions, missing edge cases, and scope traps.
   - Work questions in rounds over a decision tree.
   - The frontier is every open decision whose prerequisites are settled.
   - Ask the frontier in rounds, up to the host question-tool limit per round; spill the remainder to the next round in decision-tree order.
   - Last question of each interrogation round gains option `Lock brief as-is`; the counted cap is questions per round (host question-tool limit), and the lock option is an extra option on the last question, not an extra question.
   - At the cap with more than one question, one frontier question spills to the next round so the option stays within the cap; at cap=1, append the lock option to the single question instead of spilling (never zero questions).
   - Only interrogation rounds carry the lock option; triage, glossary, ADR, destination, and S-bounds stop (`Continue as full flow`/`Stop here`) questions are unchanged.
   - A question whose answer depends on another open question belongs to a later round, never the current one.
   - Confirmed S: interrogate until zero open points remain, then lock via step 6 with Implementation Steps; do not lock at zero critical ambiguity alone.
   - Confirmed S without an approved S exception exceeds S bounds before locking -> stop, ask via native question tool `Continue as full flow (Recommended)`, `Stop here`; full flow resumes this step normally;
     an exception-approved S never re-stops here (triage approval already made S valid despite the numbers).
   - Confirmed M: interrogate until zero open points remain, then lock via step 6.
   - M exceeds M bounds (>5 files or >8 steps) before locking -> print a 1-line note and switch to `L` (`**Size:** L` when locked); do not stop or ask.
   - Keep looping turn by turn until **zero open points** remain or the user explicitly chooses to lock.
   - After each round, recompute the frontier from settled answers and ask the next round.
   - Each interrogation round: prefix the question set with remaining open points (`<N> open points remain`), add `Lock brief as-is` to the last question, and tell the user typing "lock" locks the brief with remaining ambiguity.
   - Picking `Lock brief as-is` -> lock immediately; discard the round's other answers; step 6 writes one Decisions row per remaining open point: `| <condition> | UNRESOLVED | user locked with ambiguity remaining |`.
   - Typed "lock" in chat text keeps working identically.
   - This frontier rule governs every ax-grill question (interrogation, glossary, ADR, destination/selection).
   - Facts are found by the agent, never asked; decisions are the user's.
4. **Live Glossary:** Whenever a domain term is ambiguous or conflicting, clarify it and propose the definition to the user via the native question tool (Options: `Save to GLOSSARY`, `Edit definition`, `Skip (Recommended)`).
   - Only after approval, read `<axis_root>/.axis/GLOSSARY.md` and curate it:
     - If the concept already exists, update or merge its canonical entry.
     - Never append a duplicate.
     - Remove obsolete or conflicting entries the decision replaces.
   - Entry format: `- **Term:** 1-sentence definition. *Avoid: synonyms*`.
   - Glossary describes current language only; history lives in Git and ADRs.
5. **ADR Check:** If a decision meets ALL 3 criteria in `<axis_root>/docs/adr/README.md` (hard to reverse, surprising, real trade-off), ask via the native question tool: *"Record this decision as an ADR now?"*
   - Options: `Record ADR now (Recommended)`, `Note in brief only`, `Skip`.
   - On `Record ADR now`: next number `NNNN` = highest existing `docs/adr/NNNN-*.md` + 1 (`0001` if none).
      - Create `<axis_root>/docs/adr/NNNN-<short-title>.md` using the README template (`# NNNN: <Title>`, `Status:`, `Context:`, `Decision:`, `Consequences:`).
      - Never rewrite other README content.
      - Record the path under `ADR Needed` as `Recorded: <path>`.
      - Append one index line (path — title [keywords]) to the ## ADR Index section of <axis_root>/.axis/context.md (create the section if absent).
   - On `Note in brief only`: list the title & trade-off under `ADR Needed`; ax-plan adds its creation to `File Map`.
6. **Lock Brief:** Once zero open points remain (or the user explicitly says lock, or picks `Lock brief as-is`), check the destination per `Artifact Identity`, write the brief using the template below with `**Status:** LOCKED`, then ask the question below.
   - When locking with ambiguity remaining, write one Decisions row per remaining open point: `| <condition> | UNRESOLVED | user locked with ambiguity remaining |`.
   - When resuming, preserve the brief's existing `**Status:**` exactly — a PLANNED brief stays PLANNED even if it has no `**Plan:**` line.
   - When resuming, preserve the `**Plan:**` line exactly when present, omit it otherwise.
   - When resuming a PLANNED brief, capture the brief body as read at resume start; if this session changes any brief body content (status/Plan preservation writes do not count; compare against the body captured at resume start): each linked plan at READY ->
     run `node <axis_root>/.axis/axis.mjs set-status <plan path> DRAFT` before ending the session; each linked IN_PROGRESS plan -> print a stale-plan warning naming it, change no status; DRAFT/DONE plans untouched. No content change -> no demotion, no warning.
     Linked plan file missing or Status unreadable -> report that filename, change nothing for that plan.
   - Demotion set-status runs the local `.axis/axis.mjs` as-is without a sync compare (ADR 0016 exception for this one demotion command); sync ritual stays in ax-plan/ax-resolve/ax-code/ax-review.
   - A brief is LOCKED until `/ax-plan` writes its plan.
   - Record `**Size:** S (approved exception)` when the user approved an S exception at triage, `**Size:** S` for confirmed S without an exception, `**Size:** M` for confirmed M, `**Size:** L` otherwise.
   - `auto-continue=on` -> load `ax-code` (confirmed S) or `ax-plan` without asking (`Preference applied: auto-continue=on`).
   - At `ask`, add `Continue and remember auto-continue` (not `(Recommended)`) only if host cap allows (3->4); host-adaptive cap, never exceed; else always-wording saves `auto-continue=on` (`Preference saved: <key>=<value>`).
   - Ask: *"Brief locked at `<selected_brief_path>`. Continue with `ax-plan` in this chat?"*
     - Options: `Continue with ax-plan in this chat (Recommended)`, `Revise brief`, `Stop here`.
   - On the continue option, load skill `ax-plan` via the `skill` tool and continue in this same chat; never ask the user to re-run a command.
   - On `Revise brief`, return to step 3 carrying `<selected_brief_path>`; on `Stop here`, end.
   - Confirmed S -> step 6 options `Continue with ax-code in this chat (Recommended)`, `Revise brief`, `Stop here` instead of ax-plan options.
   - Use actual resolved `<work_dir>` path in the handoff.

## Output Template (`<selected_brief_path>`)
# Brief: <Title>
**Status:** LOCKED
**Size:** <S|M|L — S when S path confirmed (append " (approved exception)" when the user approved an S exception), M when M path confirmed, otherwise L>
**Fix attempts:** <0/3 — S briefs only; omit otherwise>
**Plan:** <plan filename — include only when resuming a brief that already has one; omit otherwise> — one such line per sub-plan when the brief has multiple plans
## Goal
<1-2 sentences>
## Scope
- **In:** <bullets>
- **Out:** <bullets>
## Codebase Findings
- `path/to/file`: <relevant constraint or pattern>
## Decisions & Edge Cases
| Condition | Decision | Exception |
| :--- | :--- | :--- |
| <condition> | <resolved decision> | <exception or leave empty> |
## Acceptance Criteria
- [ ] <one observable, testable condition>
## Implementation Steps
- <exact target file + change step; S briefs only — omit this heading for M/L briefs>
## Test Waiver
- <reason unit tests are waived for this brief, or "None">
## ADR Needed
- <short title & 1-line trade-off, or "None">
