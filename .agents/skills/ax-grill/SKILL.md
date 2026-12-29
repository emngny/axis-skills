---
name: ax-grill
description: Clarify a brief from requirements. Use when asked to grill, clarify, brainstorm, or scope a change. Do NOT use when no .axis context exists (ax-init) or new work on a LOCKED brief (ax-plan; ax-code for derived S); LOCKED resume/revision is grill work (ax-grill).
---

# Skill: ax-grill (Discovery & Interrogation)
- Stage precedence: active skill supersedes same-chat earlier-stage rules; its gates expire when the next skill loads. Safety stops of the active skill always apply.

## Locate AXIS
- Locate per `../ax-init/shared.md` §Locate; when shared.md is missing/unreadable or §Locate absent: warn and use compact fallback.
- Fallback warn strings: `shared.md missing; using compact fallback`; `shared.md §Locate absent; using compact fallback`.
- Compact fallback: collect `.axis/context.md` in cwd, ancestors, child repos; 1 -> `<axis_root>`; multiple -> ask exact path nearest `(Recommended)`; 0 -> load `ax-init` (§Skill loading); read Preferences; cancel -> stop, modify no files.
- Compact fallback rules: stored Preferences apply unasked (announce); ADR/glossary via CLI (uncertain -> all ADRs, stale -> rebuild, malformed -> all).
- Compact links: `Work Dir:` preserve; Brief/Plan links are filenames only in `<work_dir>` root; locate/select/adr/glossary/adr-refresh command absent -> stop per §Sync gate.

## Objective
- Detail: references/detail.md §Objective — read on first need this stage; missing -> warn detail.md missing; using compact rules.

## Artifact Identity
- Detail: references/detail.md §Artifact Identity — read on first need this stage; missing -> warn detail.md missing; using compact rules.

## Hard Gates
- Detail: references/detail.md §Hard Gates — read on first need this stage; missing -> warn detail.md missing; using compact rules.
- ALWAYS ask user questions per ../ax-init/shared.md §Skill loading.
- DELEGATE token-heavy read/search/verification tasks (codebase exploration, symbol/call-site checks, verbose test/diff analysis) to a subagent if the host supports it.
  - Instruct the subagent to return only a concise summary (file paths, symbols, findings). Caveman-style per shared §Subagent sessions.
- Session reuse per ../ax-init/shared.md §Subagent sessions (missing/unreadable/§ absent -> rule unavailable; spawn fresh each time).

## Workflow
- Detail: references/detail.md §Workflow — read on first need this stage; missing -> warn detail.md missing; using compact rules.

## Output Template (`<selected_brief_path>`)
- Detail: references/detail.md §Output Template (`<selected_brief_path>`) — read on first need this stage; missing -> warn detail.md missing; using compact rules.

## Compact Rules
- Objective: eliminate ambiguity and write a dated brief; never write code or an execution plan.
- Pre-check: one-file, <=2-step fix within ax-fix boundaries -> route to `/ax-fix` and stop grill (before locate).
- Steps: locate AXIS; inspect relevant code; ask one frontier question per turn until zero open points; offer `Lock brief as-is`; clarify glossary/ADR with approval; lock brief, derive S/M/L, confirm size last; write brief.
- Host record: write **Host subagents:** supported/unsupported by tool presence (new briefs only; resume keeps existing record).
- Gates: no brief while ambiguity remains unless locked; one assertion per Acceptance Criteria item; no buried branch outcomes; preserve existing artifact metadata on resume; no architectural assumptions.
- Budget: brief <=700 words (soft; status flags over brief target).
- Missing detail.md -> warn `detail.md missing; using compact rules` and continue.
