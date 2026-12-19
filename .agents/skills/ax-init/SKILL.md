---
name: ax-init
description: Initialize AXIS in a repository or multi-repo workspace. Use when user asks to set up AXIS, bootstrap the workflow, or add .axis context.
disable-model-invocation: true
---

# Skill: ax-init (Repository Bootstrap)

## Objective
Initialize AXIS at one chosen workspace/repository location with zero application-code changes. Keep all existing user data in place.

## Hard Gates
- NEVER modify application source code.
- NEVER overwrite existing user content in `.axis/context.md`, `.axis/GLOSSARY.md`, `docs/adr/README.md`, or `AGENTS.md`; preserve all other bytes.
  - Exception: the exact AGENTS diff explicitly approved under Workflow steps 3 and 9.
- NEVER deep-read all source files.
  - Scan only manifests, configs, README, and top-level directory structure.
- Treat a directory as a Git repository when it contains a `.git` file or directory.
  - Includes linked worktrees.
- Keep existing AXIS data where it is.
  - Create missing files only; never move, merge, or delete an existing setup.
- Do not create a workspace-root locator file.
- ALWAYS ask user questions (including handoff) via the host's native question tool as multiple-choice options, with exactly one marked `(Recommended)`.
  - Fall back to plain text only if no such tool exists.
- DELEGATE token-heavy repository exploration to a subagent if supported.
  - Request only a concise summary of stack, manifests, directories, and relevant constraints.

## Workflow
1. **Scan Workspace:** Treat the current directory as workspace root. Detect a root Git repository and each immediate child Git repository (`.git` file or directory). Inspect relevant manifests, configs, README files, and top-level directories (max depth 2).
2. **Select AXIS Location:** Before any other check, collect strict-ancestor `.axis/context.md` matches only: parent folders upward to the filesystem root (current folder excluded).
   - If one or more strict-ancestor matches exist, stop before creating anything, list every exact path, and ask via the native question tool: `Reuse existing AXIS (Recommended)`, `Create separate AXIS here`, `Stop here`.
   - On `Reuse existing AXIS (Recommended)`, report the existing path, stop init, and create nothing.
   - On `Create separate AXIS here`, continue the existing step 2 flow below unmodified; never move or merge.
   - On `Stop here`, stop init and create nothing.
   - If no strict-ancestor match exists, continue the existing step 2 flow below unmodified.
   - Existing check: check the workspace root and each immediate child Git repository for existing `.axis/context.md`.
   - If exactly one exists, reuse it.
   - If multiple exist, ask via the native question tool with one option per exact context path, mark the workspace-root path `(Recommended)` when present (otherwise the first listed path), and wait for selection.
   - Multiple existing contexts -> leave every other setup untouched.
   - If none exists and any direct child Git repository exists, treat the workspace as multi-repo even when the workspace root is also a Git repository.
     - Ask once via the native question tool: *"Where should AXIS live for this workspace?"*
     - If the workspace root is a Git repository, options are `Workspace root (Recommended)` and one option for each direct child Git repository.
     - If the workspace root is not a Git repository, the first direct child Git repository in alphabetical path order is `(Recommended)`.
       - Options: that child, one option for each remaining direct child Git repository, and `Workspace root (outside version control — .axis/ and docs/adr/ stay unversioned from this folder)`.
     - Wait for explicit selection; do not offer arbitrary paths or combine repositories.
    - If there are no direct child Git repositories, keep the single-repository default: use the workspace root.
    - If the workspace root is not a Git repository, state plainly that AXIS files stay unversioned and cannot be committed or backed up via Git from this folder (ancestor check in step 2).
    - For every choice, wait for explicit user selection. Never move or merge existing files.
3. **Validate AGENTS Markers Before Writing:** Identify all AGENTS targets: `<axis_root>/AGENTS.md`, plus workspace-root `AGENTS.md` when `<axis_root>` is a child.
   - Read every existing target; a missing file is also valid.
   - Do this before creating or editing context, workdir, ADR, or AGENTS files.
   - Existing target cannot be read or its markers cannot be reliably validated -> report its exact path and error and stop before any write; do not treat it as missing or invent marker contents.
   - Zero exact AXIS markers is valid and the block is appended in step 9 only if the user approves the exact proposed diff.
   - Exactly one `<!-- AXIS:START -->` followed by exactly one `<!-- AXIS:END -->` is valid.
   - Any orphan, reversed, or duplicate marker is malformed.
   - Any target malformed -> stop normal setup; show the complete proposed repair diff for all affected AGENTS files and ask for explicit approval via the native question tool (`Approve exact repair (Recommended)`, `Cancel initialization`).
     - Denied or unanswered -> stop without changing files.
     - Approved -> change only the shown AGENTS files and exactly as approved; preserve all other bytes, then validate markers in every target again.
     - Resume setup only when every target is valid.
   - On filesystem error, stop and report the error and any partial approved repair; do not claim transactional rollback.
4. **Create Context:** At the selected location, create `.axis/context.md` only if missing.
   - Keep it strictly under 250 tokens; include Stack & Versions, Directory Map, Test/Lint Commands, Hard Constraints, an empty `## ADR Index` section, and `Work Dir:`.
   - For a new root setup use `.axis/work`; for a new child setup use `<child-path>/.axis/work`, relative to workspace root.
   - Leave an existing context unchanged, including any existing `Work Dir:` value.
5. **Create Glossary:** Create `<axis_root>/.axis/GLOSSARY.md` only if missing.
   - Seed it with 5-10 core domain terms visible in the selected repository (omit generic tech terms).
   - Format: `- **Term:** 1-sentence definition. *Avoid: synonyms*`.
   - Always include `- **ADR index:** One-line-per-ADR index in context.md used to select relevant ADRs. *Avoid: ADR list, ADR catalog*`.
6. **Create Status Script:** Write `<axis_root>/.axis/axis.mjs` from the Templates section below only if missing; an existing file is preserved untouched.
7. **Create ADR Guide:** Create `<axis_root>/docs/adr/README.md` only if missing, using the ADR template below.
8. **Work Directory:** Preserve an existing `Work Dir:` value; resolve absolute paths as-is and relative paths from workspace root.
   - If absent, use `<axis_root>/.axis/work`.
   - Create the resolved directory.
   - For a new single-repository root setup, record `.axis/work`.
   - In a multi-repo workspace, keep the work directory commit-able only when `<axis_root>` is inside a Git repository.
   - A non-repository `<axis_root>` leaves `.axis/` (including the work directory) and `docs/adr/` unversioned from this folder (ancestor check in step 2) — say this plainly instead of claiming committability.
9. **AGENTS.md (Approval Required):** Write no AGENTS.md file until the user approves the exact proposed diff.
   - Show the complete diff for every target — create `<axis_root>/AGENTS.md` if missing, or update its AXIS block; when a child repository is selected, also workspace-root `AGENTS.md` if missing or its block needs updating.
   - Then ask via the native question tool: `Approve AGENTS.md writes (Recommended)`, `Skip AGENTS.md writes`.
   - If approved, apply exactly as shown:
     - Replace only the content between valid AXIS markers.
     - If markers are absent, append a complete marked block.
     - Keep every byte outside the block unchanged.
     - Repeating the operation must not add another block.
     - Make AXIS paths relative to that AGENTS.md file.
   - If denied or unanswered, write no AGENTS file, continue to step 10, and report each target as `SKIPPED`.
   - If a malformed-marker repair was already approved in step 3, the diff shown here covers only the remaining block write.
10. **Report & Handoff:** Print a 1-line status per touched file (`CREATED` / `UPDATED` / `SKIPPED`) with its path.
   - Ask via the native question tool: *"AXIS is initialized. Continue with `ax-grill` in this chat?"* (Options: `Continue with ax-grill in this chat (Recommended)`, `Stop here`).
   - On the continue option, load skill `ax-grill` via the `skill` tool and continue in this same chat; never ask the user to re-run a command.
   - On `Stop here`, end.

## Templates

### `docs/adr/README.md`
Source of truth: docs/adr/README.md in this repository — keep the copy below in sync with it.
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
- Read `<axis_path>/.axis/context.md` and `<axis_path>/.axis/GLOSSARY.md`; use the ADR Index in `<axis_path>/.axis/context.md` to select relevant files under `<axis_path>/docs/adr/`.
- For non-trivial work, follow: `ax-grill` -> `ax-plan` -> `ax-resolve` -> `ax-code` -> `ax-review`.
- Never write implementation code during `ax-grill`, `ax-plan`, or `ax-resolve`.
<!-- AXIS:END -->

### `.axis/axis.mjs`
```js
#!/usr/bin/env node
import * as fs from 'node:fs';
import * as path from 'node:path';

const ALLOWED = new Set(['LOCKED', 'PLANNED', 'DONE', 'DRAFT', 'READY', 'IN_PROGRESS', 'READY_FOR_REVIEW']);
const TRANSITIONS = { LOCKED: ['PLANNED', 'DONE'], PLANNED: ['DONE'], DRAFT: ['READY'], READY: ['IN_PROGRESS', 'DRAFT'], IN_PROGRESS: ['READY_FOR_REVIEW', 'READY', 'DONE', 'DRAFT'], READY_FOR_REVIEW: ['IN_PROGRESS', 'DONE'], DONE: ['IN_PROGRESS'] };
const [cmd, ...args] = process.argv.slice(2);

function fail(message, code) {
  console.error(message);
  process.exit(code);
}

if (cmd === 'status') {
  const dir = args[0];
  if (!dir || !fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) {
    fail(`axis: work dir not found: ${dir}`, 1);
  }
  for (const name of fs.readdirSync(dir).filter((n) => n.endsWith('.md')).sort()) {
    const text = fs.readFileSync(path.join(dir, name), 'utf8');
    const match = text.match(/^\*\*Status:\*\* (\S+)/m);
    if (match) console.log(`${name}: ${match[1]}`);
  }
} else if (cmd === 'set-status') {
  const [file, status, ...flags] = args;
  if (!ALLOWED.has(status)) fail(`axis: invalid status: ${status}`, 2);
  if (!file || !fs.existsSync(file)) fail(`axis: file not found: ${file}`, 1);
  const text = fs.readFileSync(file, 'utf8');
  const current = text.match(/^\*\*Status:\*\* (\S+)/m);
  if (!current) fail(`axis: no Status line: ${file}`, 1);
  const legal = TRANSITIONS[current[1]];
  if (status !== current[1] && !(legal && legal.includes(status))) {
    fail(`axis: illegal transition ${current[1]} -> ${status} for ${file}; legal targets: ${legal ? legal.join(', ') : 'none'}`, 2);
  }
  let next = text.replace(/^\*\*Status:\*\* \S+/m, `**Status:** ${status}`);
  if (flags.includes('--marker-ready') && !next.includes('**Implementation started from:** READY')) {
    next = next.replace(/^(\*\*Status:\*\* \S+)$/m, '$1\n**Implementation started from:** READY');
  }
  fs.writeFileSync(file, next, 'utf8');
  console.log(`axis: ${file} -> ${status}`);
} else {
  fail('axis: usage: axis.mjs status <work_dir> | set-status <file> <STATUS> [--marker-ready]', 2);
}
```
