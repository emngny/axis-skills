---
name: ax-init
description: Set up AXIS in a chosen root. Use when setting up. Do NOT use when already set up (ax-grill); separate-root/reuse-report/axis.mjs update excepted (ax-init).
---

# Skill: ax-init (Repository Bootstrap)
- Stage precedence: active skill supersedes same-chat earlier-stage rules; its gates expire when the next skill loads. Safety stops of the active skill always apply.

## Objective
- Detail: references/detail.md §Objective — read on first need this stage via `node "<canonical>" detail "<SKILL_DIR>/references/detail.md" "Objective"`; missing/unreadable -> warn detail.md missing; using compact rules (heading-not-found stops).

## Hard Gates
- Detail: references/detail.md §Hard Gates — read on first need this stage via `node "<canonical>" detail "<SKILL_DIR>/references/detail.md" "Hard Gates"`; missing/unreadable -> warn detail.md missing; using compact rules (heading-not-found stops).
- ALWAYS ask user questions per ../ax-init/shared.md §Skill loading.
- DELEGATE token-heavy repository exploration to a subagent if supported.
  - Request only a concise summary. Caveman-style per shared §Subagent sessions.
- Session reuse per ../ax-init/shared.md §Subagent sessions (missing/unreadable/§ absent -> rule unavailable; spawn fresh each time).

## Workflow
- Detail: references/detail.md §Workflow — read on first need this stage via `node "<canonical>" detail "<SKILL_DIR>/references/detail.md" "Workflow"`; missing/unreadable -> warn detail.md missing; using compact rules (heading-not-found stops).
   - Shared Locate: first need this chat -> read `../ax-init/shared.md` §Locate once; reuse in chain, never re-read; missing/unreadable/§Locate absent -> ax-init's own steps in references/detail.md §Workflow (no mini-Locate).

## Templates

### `docs/adr/README.md`
Source of truth: docs/adr/README.md — keep copy below in sync.
# Architectural Decision Records

Create an ADR (`NNNN-short-title.md`) ONLY when a decision meets ALL 3 criteria:
1. Hard to reverse.
2. Surprising to a future reader without context.
3. Involves a real trade-off between viable alternatives.

Template: `# NNNN: <Title>` / `Status:` / `Context:` (2 physical lines; older ADRs predate this form) / `Decision:` (2 physical lines; older ADRs predate this form) / `Consequences:` (bullets).

### `AGENTS.md` Block
Use `<axis_path>` as the chosen AXIS location relative to the AGENTS.md being updated (omit prefix when identical).
<!-- AXIS:START -->
## AXIS Workflow
- Read `<axis_path>/.axis/context.md`; select ADRs/glossary via axis.mjs adr/glossary CLI.
- For non-trivial work, follow: `ax-grill` -> `ax-plan` -> `ax-resolve` -> `ax-code` -> `ax-review`.
- Never write implementation code during `ax-grill`, `ax-plan`, or `ax-resolve`.
<!-- AXIS:END -->

## Compact Rules
- Objective: initialize AXIS at one `<axis_root>` with zero app-code changes.
- Steps: scan depth-2; choose root; validate AGENTS markers; compute missing set; show one combined diff; ask bundled approval.
- After approval write context.md (new: `axis-sync: update`, `auto-continue: on`), GLOSSARY.md (always incl. **ADR index:** + **Explicit selection:**), ADR README, axis.mjs, work dir, gitignore exceptions, AGENTS.md, host pointers.
- Gates: no writes before bundle approval except approved Step 3 malformed repair (applies immediately); malformed markers stop; denial -> `CANCELLED`; existing user content untouched except approved diffs; missing sibling axis.mjs -> stop.
- Missing/unreadable detail.md -> warn `detail.md missing; using compact rules` and continue (heading-not-found stops).
