---
name: ax-init
description: Initialize AXIS in a repository or multi-repo workspace. Use when user asks to set up AXIS, bootstrap the workflow, or add .axis context.
---

# Skill: ax-init (Repository Bootstrap)

## Objective
Initialize AXIS at one chosen workspace/repository location with zero application-code changes.

## Hard Gates
- NEVER modify application source code.
- NEVER overwrite existing user content in `.axis/context.md`, `.axis/GLOSSARY.md`, `docs/adr/README.md`, or `AGENTS.md`; preserve all other bytes.
  - Exception: the exact AGENTS diff explicitly approved under Workflow steps 3 and 9.
  - Exception: one `## Preferences` key line update per step 2 write procedure; preserve other bytes.
- NEVER deep-read all source files.
  - Scan only manifests, configs, README, and top-level directory structure.
- Treat a directory as a Git repository when it contains a `.git` file or directory.
  - Includes linked worktrees.
  - Create missing files only; never move, merge, or delete an existing setup.
  - Exception: approved `<axis_root>/.axis/axis.mjs` update under Workflow step 6.
  - Exception: approved `<axis_root>/docs/adr/README.md` update under Workflow step 7.
- Do not create a workspace-root locator file.
- ALWAYS ask user questions (including handoff) via the host's native question tool as multiple-choice options, with exactly one marked `(Recommended)`.
  - Fall back to plain text only if no such tool exists.
- DELEGATE token-heavy repository exploration to a subagent if supported.
  - Request only a concise summary of stack, manifests, directories, and relevant constraints.

## Workflow
1. **Scan Workspace:** Treat current directory as provisional workspace root. Detect root and immediate child Git repositories. Inspect relevant manifests, configs, README files, and top-level directories (max depth 2).
2. **Select AXIS Location:** Before any other check, collect strict-ancestor `.axis/context.md` matches only: parent folders upward to the filesystem root (current folder excluded).
   - Strict-ancestor match -> stop before creating anything, list exact paths, ask: `Reuse existing AXIS (Recommended)`, `Create separate AXIS here`, `Stop here`.
   - On `Reuse existing AXIS (Recommended)`, report path; on `Stop here`, stop init, create nothing.
   - On `Create separate AXIS here` or no strict-ancestor match -> continue step 2 below; never move or merge.
   - If no strict-ancestor .axis/context.md match exists, the current folder is inside a Git work tree, and git rev-parse --show-toplevel resolves to a different folder,
     ask via the native question tool: repo root (Recommended) / current folder / Stop here; chosen root used thereafter; re-run step 1 before step 3.
   - Existing check: workspace root + immediate child Git repos for `.axis/context.md`.
   - If exactly one exists, reuse it.
   - If multiple exist, ask with one option per exact context path, mark workspace-root `(Recommended)` when present (else first listed), plus `Stop here`.
   - If none exists and direct child Git repos exist -> multi-repo even if workspace root is also a Git repo.
     - Ask once: *"Where should AXIS live for this workspace?"*
     - Root is Git repo -> options `Workspace root (Recommended)` + one per direct child Git repo.
     - If the workspace root is not a Git repository, the first direct child Git repository in alphabetical path order is `(Recommended)`.
       - Options: that child, one per remaining direct child Git repo, and `Workspace root (no Git repository at this level — .axis/ and docs/adr/ stay unversioned from this folder only when no ancestor Git work tree contains it)`.
     - Await explicit selection; include `Stop here` last; no arbitrary paths or combined repos.
     - Question canceled or dismissed, or Stop here chosen -> stop init, create nothing.
   - No direct child Git repos -> workspace root.
   - If the chosen workspace root is inside no Git work tree (git rev-parse --show-toplevel fails there), state plainly that AXIS files stay unversioned and cannot be committed or backed up via Git from this folder (ancestor check in step 2).
   - After `<axis_root>` resolution, read `<axis_root>/.axis/context.md` `## Preferences`:
     - `- **axis-sync:** ask|update|keep`
     - `- **review-scope:** ask|full|working-tree`
     - `- **commit:** ask|commit|commit-push|never`
     - `- **push-default-branch:** ask|allowed|blocked`
     - `- **auto-continue:** ask|on|off`
     - `- **grill-triage:** ask|S|M|L`
     - Absent section/key/value or unknown -> `ask`; malformed duplicate key lines -> first wins.
     - Stored -> apply unasked (`Preference applied: <key>=<value>`); this-chat instruction wins for the run (stored unchanged unless always); safety stops (S-boundary exceeded, recovery prompts, blocker escalation, illegal transitions) win and ask; preference ignored that gate.
     - Write procedure (all skills): on remember-variant or always/never for a core decision, update/insert one key line under `## Preferences` after `Work Dir:`, before `## ADR Index` (create heading if absent; without `Work Dir:`, before `## ADR Index`; never rewrite other lines),
     announce `Preference saved: <key>=<value>`. One-off ("this once") -> apply once, write nothing.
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
     - On filesystem error, stop and report the error and any partial approved repair; do not claim transactional rollback.

**Create-If-Missing Approval Gate:** Before step 4, compute the missing set among `<axis_root>/.axis/context.md`, `<axis_root>/.axis/GLOSSARY.md`, `<axis_root>/.axis/axis.mjs`, and `<axis_root>/docs/adr/README.md`.
Resolve the work dir first (step 8 rules; default `<axis_root>/.axis/work` when context.md is missing); it joins the missing set only if that folder does not exist.
If that set is non-empty, list it and ask via the native question tool: `Initialize these files (Recommended)` / `Cancel`.
Cancel -> write nothing from step 4 onward, report cancelled, and stop; the calling skill does not proceed in that run.
Initialize these files -> continue at step 4; the create-if-missing steps below still skip targets that exist.

4. **Create Context:** At the selected location, create `.axis/context.md` only if missing.
   - Keep the template body (everything except the `## ADR Index` section) strictly under 250 tokens; include Stack & Versions, Directory Map, Test/Lint Commands, Hard Constraints,
   - an empty `## ADR Index` section, `Work Dir:`, empty `## Preferences` after it. ADR Index growth is exempt from this budget.
   - For any new setup (root or child), record `Work Dir: .axis/work` (relative to `<axis_root>`).
   - Leave an existing context unchanged, including any existing `Work Dir:` value.
5. **Create Glossary:** Create `<axis_root>/.axis/GLOSSARY.md` only if missing.
   - Seed it with 5-10 core domain terms visible in the selected repository (omit generic tech terms).
   - Format: `- **Term:** 1-sentence definition. *Avoid: synonyms*`.
   - Always include `- **ADR index:** One-line-per-ADR index in context.md used to select relevant ADRs. *Avoid: ADR list, ADR catalog*`.
   - Always include `- **Explicit selection:** User-named resolved path in this chat (handoff block's bare `/ax-code` + path line counts) or a selection-question pick. *Avoid: mentioned path, implied selection*`.
6. **Create Status Script:** Sync `<axis_root>/.axis/axis.mjs` with sibling `axis.mjs` beside this SKILL.md.
   - Sibling missing/unreadable -> stop, report exact expected path and earlier writes; never invent content.
   - Missing target -> copy sibling verbatim, report `CREATED`.
   - Existing target -> compare after normalizing `\r\n` -> `\n`; match -> no prompt, report `SKIPPED`.
   - `axis-sync=update` / `Update axis.mjs*` -> write sibling verbatim unasked, `UPDATED` (error -> stop, report path/error); remember -> `axis-sync=update`.
   - Differ at `ask` -> short summary + `Update axis.mjs and remember (Recommended)`, `Update axis.mjs (once)`, `Keep existing and remember`, `Show diff`.
   - `Show diff` -> print unified diff, re-ask the same option list with `Keep existing (once)` replacing `Show diff`.
   - Host cap <4 -> drop remember variants first: `Update axis.mjs (Recommended)`, `Show diff`, `Keep existing` (after diff: same minus `Show diff`); always/never writes.
   - `axis-sync=keep` / `Keep existing*` or unanswered -> local copy, `SKIPPED`; remember -> `axis-sync=keep`.
7. **Create ADR Guide:** Sync `<axis_root>/docs/adr/README.md` with the ADR template below.
   - Missing target -> create from the template below, report `CREATED`.
   - Existing target -> same normalize compare as step 6; match -> no prompt, report `SKIPPED`.
   - Differ -> short summary + options `Update ADR README (Recommended)`, `Show diff`, `Keep existing`.
   - `Show diff` -> print unified diff, re-ask `Update ADR README (Recommended)` / `Keep existing`.
   - `Update ADR README` -> write template verbatim, report `UPDATED` (error -> stop, report path/error).
   - `Keep existing` or unanswered -> leave untouched, report `SKIPPED`, continue setup.
8. **Work Directory:** Preserve an existing `Work Dir:` value; resolve absolute paths as-is and relative paths from `<axis_root>`.
   - If absent, use `<axis_root>/.axis/work`.
   - Create the resolved directory.
   - If `<axis_root>` is inside a Git repository:
   - Probe mismatch -> report exact check-ignore commands/exits, offer `.gitignore` revert, never claim tracked.
     - Shared files: check `git -C <axis_root> check-ignore -q -- .axis/context.md` (exit 0 = ignored, exit 1 = not ignored; other exit -> report exact command/exit, continue without asking).
       - Ignored -> say plainly `context.md`/`GLOSSARY.md`/`axis.mjs` stay uncommitted and unshared with the team until tracked; ask `Add gitignore exception for shared AXIS files (Recommended)`, `Leave shared AXIS files ignored`.
         Declined/unanswered -> write nothing; the plain uncommitted/unshared message above stands; continue setup.
       - Exception chosen -> show exact proposed `.gitignore` diff first, fixed order: `!.axis/`, `/.axis/*`, `!.axis/context.md`, `!.axis/GLOSSARY.md`, `!.axis/axis.mjs`; ask `Approve .gitignore write (Recommended)`, `Skip .gitignore write`.
       - Approved -> write exactly as shown; verify `git -C <axis_root> check-ignore -q -- .axis/context.md` and `-- .axis/axis.mjs` exit 1, and `git -C <axis_root> check-ignore -q -- <work_dir>/probe` exits 0 (work not opted in yet; a later work opt-in re-probes it).
     - Work dir: `<work_dir>` outside `.axis/` -> say plainly the work-dir exception is unavailable for paths outside `.axis/`, then continue setup. Under `.axis/` -> check `git -C <axis_root> check-ignore -q -- <work_dir>` (same exit handling).
       - Ignored -> say plainly briefs/plans under `<work_dir>` stay uncommitted until tracked or shared by other means; ask `Leave work dir ignored (Recommended)`, `Add gitignore exception so work is tracked`.
       - Work exception chosen -> show exact diff first (appended at the end of `.gitignore`): `!.axis/`, `/.axis/*` only when the shared-files block was not already written, then `!.axis/work/`, `!.axis/work/**`;
         deeper work dirs: pair each intermediate negation with its blanket re-ignore: `!.axis/<a>/`, `/.axis/<a>/*`, `!.axis/<a>/<b>/`, `/.axis/<a>/<b>/*`, then
         `!.axis/<work_rel>/`, `!.axis/<work_rel>/**`; immediate re-ignore keeps non-work siblings ignored; ask Approve/Skip as above.
       - Approved -> write exactly as shown; verify `git -C <axis_root> check-ignore -q -- <work_dir>/probe` exits 1.
   - A `<axis_root>` inside no Git work tree leaves `.axis/` (including work dir) and `docs/adr/` unversioned from this folder; say so plainly instead of claiming committability.
9. **AGENTS.md (Approval Required):** Write no AGENTS.md file until the user approves the exact proposed diff.
   - Show the complete diff for every target: create `<axis_root>/AGENTS.md` if missing or update its AXIS block; child repo selected -> also workspace-root `AGENTS.md` if missing or block needs updating.
   - Host pointers (same approval): beside each target above (incl. workspace-root target),
     if `CLAUDE.md` already exists there and has no line equal to `@AGENTS.md`, include in the shown diff one appended final line `@AGENTS.md` (insert a newline first when the file does not end with one);
     if `GEMINI.md` already exists there and does not already contain the exact pointer sentence, include one appended final line `Read and follow the instructions in AGENTS.md in this directory.` (newline first if needed).
   - Pointer files that do not exist are not created; denied/unanswered approval leaves pointer files byte-unchanged and step 10 reports each pointer target SKIPPED.
   - Then ask via the native question tool: `Approve AGENTS.md writes (Recommended)`, `Skip AGENTS.md writes`.
   - If approved, apply exactly as shown:
     - Replace only the content between valid AXIS markers.
     - If markers are absent, append a complete marked block.
     - Repeating the operation must not add another block.
     - Make AXIS paths relative to that AGENTS.md file.
   - If denied or unanswered, write no AGENTS file, continue to step 10, and report each target as `SKIPPED`.
   - If a malformed-marker repair was already approved in step 3, the diff shown here covers only the remaining block write.
10. **Report & Handoff:** Print a 1-line status per touched file (`CREATED` / `UPDATED` / `SKIPPED`) with its path.
   - Determine calling skill from this chat: the skill that auto-loaded ax-init, if any (direct /ax-init: none; unidentifiable: unknown).
   - `auto-continue=on` -> known caller loads `<caller>`, direct loads `ax-grill`, unasked (`Preference applied: auto-continue=on`); unknown caller asks which skill.
   - At `ask`, known/direct gain `and remember auto-continue` if cap allows (saves `auto-continue=on`).
   - Known caller: ask *"AXIS is initialized. Continue with `<caller>` in this chat?"* (Options: `Continue with <caller> in this chat (Recommended)`,
     `Continue with ax-grill in this chat`, `Stop here`; if `<caller>` is ax-grill omit the duplicate ax-grill option).
   - Continue with `<caller>` (or `ax-grill` when chosen) -> load via `skill` tool, continue same chat; it re-runs Locate/selection from the top; never ask user to re-run a command.
   - Direct invocation: ask *"AXIS is initialized. Continue with `ax-grill` in this chat?"* (Options: `Continue with ax-grill in this chat (Recommended)`, `Stop here`).
   - Unknown caller: ask *"AXIS is initialized. Which skill should continue?"* (Options: `Continue with ax-grill in this chat (Recommended)`, `Continue with ax-plan in this chat`,
     `Continue with ax-resolve in this chat`, `Continue with ax-code in this chat`, `Continue with ax-review in this chat`, `Stop here`); load chosen skill same chat.
   - Reload loop: if a reloaded caller auto-loads ax-init again for the same missing target, stop and report the exact missing path/root mismatch.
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
