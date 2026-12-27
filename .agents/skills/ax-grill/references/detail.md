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
- One assertion per Acceptance Criteria item; split compound items.
- NEVER bury a branch outcome in a subordinate clause (`so`, `therefore`, `which means`).
  - Write each outcome on its own line: `condition -> outcome`.
- NEVER delete a condition, exception, or negation to shorten an item; split instead; each rule appears exactly once.

## Workflow
1. **Load Context:** Apply `Locate AXIS`. Ensure `<work_dir>` exists.
2. **Inspect Code:** Search only relevant modules, schemas, and entry points related to the user's request.
3. **Interrogate (Loop Until Clear):** Surface hidden coupling, contradictions, missing edge cases, and scope traps.
   - Work questions in rounds over a decision tree.
   - The frontier is every open decision whose prerequisites are settled.
   - Ask the frontier in rounds, up to the host question-tool limit per round; spill the remainder to the next round in decision-tree order.
   - Last question of each interrogation round gains option `Lock brief as-is`; the counted cap is questions per round (host question-tool limit), and the lock option is an extra option on the last question, not an extra question.
   - At the cap with more than one question, one frontier question spills to the next round so the option stays within the cap; at cap=1, append the lock option to the single question instead of spilling (never zero questions).
   - Only interrogation rounds carry the lock option; glossary, ADR, destination questions are unchanged.
   - A question whose answer depends on another open question belongs to a later round, never the current one.
   - Interrogate until zero open points remain for every size; size is derived at lock (step 6), never confirmed mid-flow.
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
6. **Lock Brief:** Once zero open points remain (or the user explicitly says lock, or picks `Lock brief as-is`), check the destination per `Artifact Identity`.
   - Derive `**Size:**` at lock from settled scope: (<=2 files and <=4 steps) -> `S`; (<=5 files and <=8 steps) -> `M`; (>5 files or >8 steps) -> `L`.
   - Last grill question at lock, before the step-6 handoff ask: `Confirm derived size <S|M|L> (Recommended)`; add `Approve S exception (skips ax-plan and ax-resolve)` only when derived M/L and zero open points; add `Revise brief`.
   - Confirmation -> derived size; approval -> `**Size:** S (approved exception)`; `Revise brief` -> ask what to change, return to step 3, brief not yet written, handoff skipped; locked `S` (derived or approved exception) includes `## Implementation Steps`.
   - Locked with ambiguity remaining -> derived `L`; ask offers only `Confirm derived size L (Recommended)` / `Revise brief`.
   - Write the brief using the template below with `**Status:** LOCKED`, then ask the question below.
   - When locking with ambiguity remaining, write one Decisions row per remaining open point: `| <condition> | UNRESOLVED | user locked with ambiguity remaining |`.
   - When resuming, preserve the brief's existing `**Status:**` exactly — a PLANNED brief stays PLANNED even if it has no `**Plan:**` line.
   - When resuming, preserve the `**Plan:**` line exactly when present, omit it otherwise.
   - When resuming a PLANNED brief, capture the brief body as read at resume start; if this session changes any brief body content (status/Plan preservation writes do not count; compare against the body captured at resume start): each linked plan at READY ->
     run `node <axis_root>/.axis/axis.mjs set-status <plan path> DRAFT` before ending the session; each linked IN_PROGRESS plan -> print a stale-plan warning naming it, change no status; DRAFT/DONE plans untouched. No content change -> no demotion, no warning.
     Linked plan file missing or Status unreadable -> report that filename, change nothing for that plan.
   - Demotion set-status runs the local `.axis/axis.mjs` as-is without a sync compare (ADR 0016 exception for this one demotion command); sync ritual stays in ax-plan/ax-resolve/ax-code/ax-review.
   - A brief is LOCKED until `/ax-plan` writes its plan.
   - Host subagents: if a subagent tool exists in this host's tool catalog write **Host subagents:** supported, else unsupported. On resume keep an existing record as-is; never add it to an old brief that lacks it (one-time migration backfill excepted).
   - After the derived-size question, `auto-continue=on` -> load `ax-code` (locked `S`, including an approved exception) or `ax-plan` without the handoff ask per ../ax-init/shared.md §Skill loading (`Preference applied: auto-continue=on`).
   - At `ask`, add `Continue and remember auto-continue` (not `(Recommended)`) only if host cap allows (3->4); host-adaptive cap, never exceed; else always-wording saves `auto-continue=on` (`Preference saved: <key>=<value>`).
   - Ask: *"Brief locked at `<selected_brief_path>`. Continue with `ax-plan` in this chat?"*
     - Options: `Continue with ax-plan in this chat (Recommended)`, `Revise brief`, `Stop here`.
   - On the continue option, load `ax-plan` per ../ax-init/shared.md §Skill loading and continue in this same chat; never ask the user to re-run a command.
   - On `Revise brief`, return to step 3 carrying `<selected_brief_path>`; on `Stop here`, end.
   - Derived S (including an approved exception) -> step 6 options `Continue with ax-code in this chat (Recommended)`, `Revise brief`, `Stop here` instead of ax-plan options.
   - Use actual resolved `<work_dir>` path in the handoff.

## Output Template (`<selected_brief_path>`)
# Brief: <Title>
**Status:** LOCKED
**Size:** <derived at lock: S <=2 files/<=4 steps, M <=5 files/<=8 steps, else L; S (approved exception) when approved at lock; L when locked with ambiguity>
**Host subagents:** <supported|unsupported>
**Fix attempts:** <0/3 — S briefs only; omit otherwise>
**Partial code:** <comma-separated paths suffixed (modified)/(created) — ax-code writes only at the S-bounds stop; omit otherwise>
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
