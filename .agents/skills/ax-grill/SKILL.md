---
name: ax-grill
description: Clarify task requirements and produce a brief. Use when user asks to grill, clarify, brainstorm, or scope a change before planning.
---

# Skill: ax-grill (Discovery & Interrogation)

## Locate AXIS
- Collect `.axis/context.md` matches: current folder, every ancestor to filesystem root, immediate child Git repositories (`.git` file/directory) of current folder. Deduplicate by path.
- Exactly one match -> treat as `<axis_root>`, no asking.
- Multiple matches -> ask exact path, never choose automatically; mark nearest-to-current-folder match `(Recommended)` (self, ancestors upward, then children); wait for selection.
- Zero matches -> stop, direct user to `/ax-init`.
- Treat the selected location as `<axis_root>`.
  - Read `<axis_root>/.axis/context.md` and `<axis_root>/.axis/GLOSSARY.md`.
- ADR selection:
  - For ADRs, use the `## ADR Index` section in `<axis_root>/.axis/context.md` (one line per ADR: repository-relative path — title [keywords]).
  - Read in full only ADRs matching the current task; when relevance is uncertain, read it.
  - If the index section is missing, generate it on this call from each `docs/adr/NNNN-*.md` filename, title line, and opening lines — silently, as derived data.
  - If index line count differs from the count of `docs/adr/NNNN-*.md` files, refresh it (add missing, drop stale) before selecting.
  - If the index is malformed or a listed file is missing, fall back to reading all ADRs.
  - Compute this index in memory for selection only; never write `.axis/context.md` here.
  - Only `ax-init` creates the section; `ax-grill` (when recording an ADR) and `ax-code` (when creating a planned ADR) append to it (creating the section if absent), never rewriting existing lines.
- Preserve the context's `Work Dir:` value.
  - Resolve absolute paths as-is and relative paths from `<axis_root>`.
  - If absent, use `<axis_root>/.axis/work`.
  - Use the resolved path as `<work_dir>` for all brief, plan, and handoff paths.
- Stored **Brief:**/**Plan:** links are filenames only, resolved inside `<work_dir>` root.
  - Date/topic and inside-`<work_dir>` checks unchanged.

## Objective
Eliminate all critical ambiguity before planning. Output a dated, topic-named brief under `<work_dir>`.

## Artifact Identity
- Brief identity:
  - Name each new brief `<work_dir>/01-YYYY-MM-DD-<topic>-brief.md`.
  - Use the local current date when creating it.
  - Derive `<topic>` from the final brief title as concise lowercase ASCII kebab-case; transliterate Turkish characters.
  - These placeholders describe the pattern and are never written literally.
- Destination check:
  - Check the exact destination before writing.
  - If it exists, ask with the native question tool whether to resume that exact brief or start a distinct topic/identity; recommend starting a distinct job.
  - If resuming, preserve and continue its content rather than resetting it.
  - When resuming, preserve the brief's existing `**Status:**` and `**Plan:**` metadata; never downgrade `PLANNED` to `LOCKED`.
  - Never overwrite another task or rename existing artifacts.
  - When starting distinct identity, get a distinct title/topic and recompute the destination; repeat the existence check before writing.

## Hard Gates
- NEVER write implementation code or an execution plan.
- NEVER ask questions already answered by the codebase or existing docs.
- NEVER proceed to `ax-plan` automatically; after writing the brief, continue only when the user selects the continue option in step 6.
- NEVER append to GLOSSARY.md or create an ADR file without explicit user approval via the native question tool.
- NEVER write the brief while ANY ambiguity, unhandled edge case, or unconfirmed assumption remains (unless the user explicitly says "lock").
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
   - Size triage: if work meets S criteria (<=2 target files, <=4 implementation steps, zero critical ambiguity after inspection), ask via question tool `S short path (Recommended)`, `Full flow` before Interrogate.
   - If work is 3-5 target files and <=8 implementation steps with zero critical ambiguity after inspection, ask via question tool `M path (Recommended)`, `S exception (skips ax-plan and ax-resolve)`, `Full flow` before Interrogate.
   - If work exceeds the S bounds and is not M-eligible but zero critical ambiguity remains, also offer `S exception (skips ax-plan and ax-resolve)` at triage; user approval makes S valid despite the numbers.
   - Never offer S, M path, or S exception while critical ambiguity remains.
3. **Interrogate (Loop Until Clear):** Surface hidden coupling, contradictions, missing edge cases, and scope traps.
   - Work questions in rounds over a decision tree.
   - The frontier is every open decision whose prerequisites are settled.
   - Ask the whole frontier in one round, with no per-round question limit.
   - A question whose answer depends on another open question belongs to a later round, never the current one.
   - Confirmed S: interrogate critical ambiguity only; once zero critical ambiguity remains, lock via step 6 with Implementation Steps; do not run the full zero-open-points loop.
   - Confirmed S exceeds S bounds before locking -> stop, ask via native question tool `Continue as full flow (Recommended)`, `Stop here`; full flow resumes this step normally.
   - Confirmed M: interrogate with the full loop until zero open points remain (not the S critical-ambiguity-only shortcut).
   - M exceeds M bounds (3-5 files or <=8 steps) before locking -> print a 1-line note and switch to `L` (`**Size:** L` when locked); do not stop or ask.
   - Keep looping turn by turn until **zero open points** remain or the user explicitly chooses to lock.
   - After each round, recompute the frontier from settled answers and ask the next round.
   - Word each question so yes accepts the recommended answer.
   - This frontier rule governs every ax-grill question (interrogation, glossary, ADR, destination/selection).
   - Facts are found by the agent, never asked; decisions are the user's.
4. **Live Glossary:** Whenever a domain term is ambiguous or conflicting, clarify it and propose the definition to the user via the native question tool (Options: `Save to GLOSSARY (Recommended)`, `Edit definition`, `Skip`).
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
6. **Lock Brief:** Once zero critical ambiguity remains (or user says lock), check the destination per `Artifact Identity`, write the brief using the template below with `**Status:** LOCKED`, then ask the question below.
   - When resuming, preserve the brief's existing `**Status:**` exactly — a PLANNED brief stays PLANNED even if it has no `**Plan:**` line.
   - When resuming, preserve the `**Plan:**` line exactly when present, omit it otherwise.
   - A brief is LOCKED until `/ax-plan` writes its plan.
   - Record `**Size:** S` for confirmed S, `**Size:** M` for confirmed M, `**Size:** L` otherwise.
   - Ask: *"Brief locked at `<selected_brief_path>`. Continue with `ax-plan` in this chat?"*
     - Options: `Continue with ax-plan in this chat (Recommended)`, `Revise brief`, `Stop here`.
   - On the continue option, load skill `ax-plan` via the `skill` tool and continue in this same chat; never ask the user to re-run a command.
   - On `Revise brief`, return to step 3; on `Stop here`, end.
   - Confirmed S -> step 6 options `Continue with ax-code in this chat (Recommended)`, `Revise brief`, `Stop here` instead of ax-plan options.
   - Use actual resolved `<work_dir>` path in the handoff.

## Output Template (`<selected_brief_path>`)
# Brief: <Title>
**Status:** LOCKED
**Size:** <S|M|L — S when S path confirmed, M when M path confirmed, otherwise L>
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
- <exact target file + change step; S briefs only>
## ADR Needed
- <short title & 1-line trade-off, or "None">
