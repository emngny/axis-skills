---
name: ax-init
description: Initialize AXIS in a repository or multi-repo workspace.
disable-model-invocation: true
---

# Skill: ax-init (Repository Bootstrap)

## Objective
Initialize AXIS at one chosen workspace/repository location with zero application-code changes. Keep all existing user data in place.

## Hard Gates
- NEVER modify application source code.
- NEVER overwrite existing user content in `.axis/context.md`, `.axis/GLOSSARY.md`, `docs/adr/README.md`, or `AGENTS.md`, except for the exact AGENTS marker repair diff explicitly approved under Workflow step 3; preserve all other bytes.
- NEVER deep-read all source files; scan only manifests, configs, README, and top-level directory structure.
- Treat a directory as a Git repository when it contains a `.git` file or directory; this includes linked worktrees.
- Keep existing AXIS data where it is. Create missing files only; never move, merge, or delete an existing setup.
- Do not create a workspace-root locator file.
- ALWAYS ask user questions (including handoff) via the host's native question tool as multiple-choice options, with exactly one marked `(Recommended)`. Fall back to plain text only if no such tool exists.
- DELEGATE token-heavy repository exploration to a subagent if supported; request only a concise summary of stack, manifests, directories, and relevant constraints.

## Workflow
1. **Scan Workspace:** Treat the current directory as workspace root. Detect a root Git repository and each immediate child Git repository (`.git` file or directory). Inspect relevant manifests, configs, README files, and top-level directories (max depth 2).
2. **Select AXIS Location:** Check the workspace root and each immediate child Git repository for existing `.axis/context.md`.
   - If exactly one exists, reuse it. If multiple exist, ask via the native question tool with one option per exact context path, mark the workspace-root path `(Recommended)` when present (otherwise the first listed path), and wait for selection. Leave every other setup untouched.
   - If none exists and any direct child Git repository exists, treat the workspace as multi-repo even when the workspace root is also a Git repository. Ask once via the native question tool: *"Where should AXIS live for this workspace?"* Options: `Workspace root (Recommended)` and one option for each direct child Git repository. Wait for explicit selection; do not offer arbitrary paths or combine repositories.
    - If there are no direct child Git repositories, keep the single-repository default: use the workspace root.
    - For every choice, wait for explicit user selection. Never move or merge existing files.
3. **Validate AGENTS Markers Before Writing:** Identify all AGENTS targets: `<axis_root>/AGENTS.md`, plus workspace-root `AGENTS.md` when `<axis_root>` is a child. Read every existing target; a missing file is also valid. If an existing target cannot be read or its markers cannot be reliably validated, report its exact path and error and stop before any write; do not treat it as missing or invent marker contents. Do this before creating or editing context, workdir, ignore, ADR, or AGENTS files. Zero exact AXIS markers is valid and the block is appended during normal initialization. Exactly one `<!-- AXIS:START -->` followed by exactly one `<!-- AXIS:END -->` is valid. Any orphan, reversed, or duplicate marker is malformed. If any target is malformed, stop normal setup; show the complete proposed repair diff for all affected AGENTS files and ask for explicit approval via the native question tool (`Approve exact repair (Recommended)`, `Cancel initialization`). If denied or unanswered, stop without changing files. If approved, change only the shown AGENTS files and exactly as approved; preserve all other bytes, then validate markers in every target again. Resume setup only when every target is valid. On filesystem error, stop and report the error and any partial approved repair; do not claim transactional rollback.
4. **Create Context:** At the selected location, create `.axis/context.md` only if missing. Keep it strictly under 150 tokens; include Stack & Versions, Directory Map, Test/Lint Commands, Hard Constraints, and `Work Dir:`. For a new root setup use `.axis/work`; for a new child setup use `<child-path>/.axis/work`, relative to workspace root. Leave an existing context unchanged, including any existing `Work Dir:` value.
5. **Create Glossary:** Create `<axis_root>/.axis/GLOSSARY.md` only if missing. Seed it with 5-10 core domain terms visible in the selected repository (omit generic tech terms). Format: `- **Term:** 1-sentence definition. *Avoid: synonyms*`.
6. **Create ADR Guide:** Create `<axis_root>/docs/adr/README.md` only if missing, using the ADR template below.
7. **Work Directory:** Preserve an existing `Work Dir:` value; resolve absolute paths as-is and relative paths from workspace root. If absent, use `<axis_root>/.axis/work`. Create the resolved directory. For a new single-repository root setup, record `.axis/work` and append `.axis/work/` to that repository's `.gitignore` once. In a multi-repo workspace, keep the work directory commit-able; do not add it to `.gitignore`.
8. **AGENTS.md:** Create `<axis_root>/AGENTS.md` if missing, or update its AXIS block; when a child repository is selected, also create or update workspace-root `AGENTS.md`. Replace only the content between valid AXIS markers. If markers are absent, append a complete marked block. Keep every byte outside the block unchanged; repeating the operation must not add another block. In each file, make AXIS paths relative to that AGENTS.md file.
9. **Report & Handoff:** Print a 1-line status per touched file (`CREATED` / `UPDATED` / `SKIPPED`) with its path. Ask via the native question tool: *"AXIS is initialized. Continue with `ax-grill` in this chat?"* (Options: `Continue with ax-grill in this chat (Recommended)`, `Stop here`). On the continue option, load skill `ax-grill` via the `skill` tool and continue in this same chat; never ask the user to re-run a command. On `Stop here`, end.

## Templates

### `docs/adr/README.md`
# Architectural Decision Records
Create an ADR (`NNNN-short-title.md`) ONLY when a decision meets ALL 3 criteria:
1. Hard to reverse.
2. Surprising to a future reader without context.
3. Involves a real trade-off between viable alternatives.

Template: `# NNNN: <Title>` / `Status:` / `Context:` (2 lines) / `Decision:` (2 lines) / `Consequences:` (bullets).

### `AGENTS.md` Block
Use `<axis_path>` as the chosen AXIS location relative to the AGENTS.md being updated (omit the prefix when both locations are the same).
<!-- AXIS:START -->
## AXIS Workflow
- Read `<axis_path>/.axis/context.md` and `<axis_path>/.axis/GLOSSARY.md`; use `<axis_path>/docs/adr/`.
- For non-trivial work, follow: `ax-grill` -> `ax-plan` -> `ax-resolve` -> `ax-code` -> `ax-review`.
- Never write implementation code during `ax-grill`, `ax-plan`, or `ax-resolve`.
<!-- AXIS:END -->
