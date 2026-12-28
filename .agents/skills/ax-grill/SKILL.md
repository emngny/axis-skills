---
name: ax-grill
description: Clarify a brief from requirements. Use when asked to grill, clarify, brainstorm, or scope a change. Do NOT use when no .axis context exists (ax-init) or new work on a LOCKED brief (ax-plan; ax-code for derived S); LOCKED resume/revision is grill work (ax-grill).
---

# Skill: ax-grill (Discovery & Interrogation)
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
- Detail: references/detail.md §Objective — read on first need this stage; missing -> stop, report absolute path <skills_dir>/ax-grill/references/detail.md.

## Artifact Identity
- Detail: references/detail.md §Artifact Identity — read on first need this stage; missing -> stop, report absolute path <skills_dir>/ax-grill/references/detail.md.

## Hard Gates
- Detail: references/detail.md §Hard Gates — read on first need this stage; missing -> stop, report absolute path <skills_dir>/ax-grill/references/detail.md.
- ALWAYS ask user questions per ../ax-init/shared.md §Skill loading.
- DELEGATE token-heavy read/search/verification tasks (codebase exploration, symbol/call-site checks, verbose test/diff analysis) to a subagent if the host supports it.
  - Instruct the subagent to return only a concise summary (file paths, symbols, findings).
- Session reuse per ../ax-init/shared.md §Subagent sessions (missing/unreadable/§ absent -> rule unavailable; spawn fresh each time).

## Workflow
- Detail: references/detail.md §Workflow — read on first need this stage; missing -> stop, report absolute path <skills_dir>/ax-grill/references/detail.md.

## Output Template (`<selected_brief_path>`)
- Detail: references/detail.md §Output Template (`<selected_brief_path>`) — read on first need this stage; missing -> stop, report absolute path <skills_dir>/ax-grill/references/detail.md.
