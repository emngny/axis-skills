---
name: ax-init
description: Initialize AXIS in a repository or multi-repo workspace. Use when user asks to set up AXIS, bootstrap the workflow, or add .axis context.
---

# Skill: ax-init (Repository Bootstrap)
- Stage precedence: active skill supersedes same-chat earlier-stage rules; its gates expire when the next skill loads. Safety stops of the active skill always apply.

## Objective
Initialize AXIS at one chosen workspace/repository location with zero application-code changes.

## Hard Gates
- NEVER modify application source code.
- NEVER overwrite existing user content in `.axis/context.md`, `.axis/GLOSSARY.md`, `docs/adr/README.md`, `AGENTS.md`; preserve all other bytes.
  - Exception: exact AGENTS diff explicitly approved under Workflow steps 3 and 9.
  - Exception: one `## Preferences` key line update per step 2 write procedure; preserve other bytes.
- NEVER deep-read all source files.
  - Scan only manifests, configs, README, and top-level dirs.
- Treat a directory as a Git repository when it contains a `.git` file or directory.
  - Includes linked worktrees.
  - Create missing files only; never move, merge, or delete an existing setup.
  - Exception: approved `<axis_root>/.axis/axis.mjs` update under Workflow step 6.
  - Exception: approved `<axis_root>/docs/adr/README.md` update under Workflow step 7.
- Do not create a workspace-root locator file.
- ALWAYS ask user questions (incl. handoff) via the host's native question tool as multiple-choice options, exactly one marked `(Recommended)`.
  - Fall back to plain text only if none exists.
- DELEGATE token-heavy repository exploration to a subagent if supported.
  - Request only a concise summary of stack, manifests, directories, and relevant constraints.

## Workflow
1. **Scan Workspace:** Treat current directory as provisional workspace root. Detect root and immediate child Git repositories. Inspect relevant manifests, configs, README files, and top-level directories (max depth 2).
2. **Select AXIS Location:** Before any other check, collect strict-ancestor `.axis/context.md` matches only: parent folders upward to the filesystem root (current folder excluded).
   - Strict-ancestor match -> stop before creating anything, list exact paths, ask: `Reuse existing AXIS (Recommended)`, `Create separate AXIS here`, `Stop here`.
   - On `Reuse existing AXIS (Recommended)`, report path; on `Stop here`, stop, create nothing.
   - On `Create separate AXIS here` or no strict-ancestor match -> continue step 2; never move or merge.
   - If no strict-ancestor .axis/context.md match exists, the current folder is inside a Git work tree, and git rev-parse --show-toplevel resolves to a different folder,
     ask via the native question tool: repo root (Recommended) / current folder / Stop here; chosen root used thereafter; re-run step 1 before step 3.
   - Check workspace root + immediate child Git repos for `.axis/context.md`.
   - If exactly one exists, reuse it.
   - If multiple exist, ask one option per exact context path, mark workspace-root `(Recommended)` when present (else first listed), plus `Stop here`.
   - No match and direct child Git repos exist -> multi-repo even if workspace root is also a Git repo.
     - Ask once: *"Where should AXIS live for this workspace?"*
     - Root is Git repo -> options `Workspace root (Recommended)` + one per direct child Git repo.
     - If the workspace root is not a Git repository, the first direct child Git repository in alphabetical path order is `(Recommended)`.
       - Options: that child, each other direct child repo, and `Workspace root (no Git repository at this level — .axis/ and docs/adr/ stay unversioned from this folder only when no ancestor Git work tree contains it)`.
     - Await explicit selection; `Stop here` last; no arbitrary paths or combined repos.
     - Question canceled or dismissed, or Stop here chosen -> stop init, create nothing.
   - No direct child Git repos -> workspace root.
   - Chosen root inside no Git work tree (git rev-parse --show-toplevel fails there) -> say plainly AXIS files stay unversioned, cannot be committed or backed up via Git from this folder (ancestor check in step 2).
   - Shared Locate: first need this chat -> read `../ax-init/shared.md` §Locate once; reuse in chain, never re-read; missing/unreadable/§Locate absent -> ax-init's own steps below (no mini-Locate).
   - After `<axis_root>` resolution, read `<axis_root>/.axis/context.md` `## Preferences`:
     - `- **axis-sync:** ask|update|keep`
     - `- **review-scope:** ask|full|working-tree`
     - `- **commit:** ask|commit|commit-push|never`
     - `- **push-default-branch:** ask|allowed|blocked`
     - `- **auto-continue:** ask|on|off (on = same-chat-Recommended handoffs only)`
     - `- **grill-triage:** ask|S|M|L`
     - Absent section/key/value or unknown -> `ask`; malformed duplicate key lines -> first wins.
     - Stored -> apply unasked (`Preference applied: <key>=<value>`); this-chat instruction wins for the run (stored unchanged unless always); safety stops (S-boundary exceeded, recovery prompts, blocker escalation, illegal transitions) win and ask (preference ignored).
     - Write procedure (all skills): on remember-variant or always/never for a core decision, update/insert one key line under `## Preferences` after `Work Dir:`, before `## ADR Index` (create heading if absent; without `Work Dir:`, before `## ADR Index`; never rewrite other lines),
     announce `Preference saved: <key>=<value>`. One-off ("this once") -> apply once, write nothing.
3. **Validate AGENTS Markers Before Writing:** Targets: `<axis_root>/AGENTS.md`, plus workspace-root `AGENTS.md` when `<axis_root>` is a child.
   - Read every existing target before creating/editing context, workdir, ADR, or AGENTS files; missing file valid.
   - Unreadable target or unvalidatable markers -> report exact path/error, stop before any write; never treat as missing or invent contents.
   - Zero exact AXIS markers is valid; block appends in step 9 only if user approves exact proposed diff.
   - Exactly one `<!-- AXIS:START -->` and one `<!-- AXIS:END -->` is valid.
   - Any orphan, reversed, or duplicate marker is malformed.
   - Any malformed target -> stop normal setup; show complete repair diff for affected AGENTS files; ask native question tool (`Approve exact repair (Recommended)`, `Cancel initialization`).
     - Denied/unanswered -> stop, change no files.
     - Approved -> change only shown AGENTS files exactly as approved; preserve other bytes; re-validate markers in every target.
     - Filesystem error -> stop, report error and partial approved repair; never claim rollback.

**Bundled Approval Gate:** Before step 4, compute the missing set among `<axis_root>/.axis/{context.md,GLOSSARY.md,axis.mjs}` and `<axis_root>/docs/adr/README.md`; work dir first (step 8; default `<axis_root>/.axis/work` if context.md missing), joined if absent.
- If that set is non-empty, list it. 4-9 propose only (no write before bundle approval; approved Step 3 malformed repair applies immediately, excluded); location/root, sync (`Show diff`), ADR README, Step 8 exceptions pre-bundle.
- Step 2 preference writes (incl. pre-bundle axis-sync remember variants) land only after bundle approval; Skip/denial lands no preference.
- After Step 9: ONE combined diff per target in write order; ask `Approve bundled init writes (Recommended)`, `Skip bundled init writes`; created -> `CREATED <path> (<source/template summary; axis.mjs: size + sibling path, never body>)`;
  modified -> unified diff; Work Dir -> `CREATED DIR <path>` line only.
- Uncomputable target diff -> excluded, `SKIPPED` + reason; rest asked once.
- Approved -> apply: (1) created/updated init files, (2) axis.mjs sync, (3) ADR README update, (4) Work Dir, (5) .gitignore, (6) AGENTS.md + host pointers.
  Step 8 verification probes after (5), before (6) resumes; mismatch offers `.gitignore`-only revert, other landed writes stay.
  Write failure -> stop further writes, report exact path/error + landed; never claim unlanded done.
- Denied/unanswered: Cancel -> write nothing from step 4 onward; print `CANCELLED` + per-target `SKIPPED`; stop before step 10 (auto-loaded/direct); the calling skill does not proceed.

4. **Create Context:** At selected `<axis_root>`, create `.axis/context.md` if missing.
   - Keep the template body (everything except the `## ADR Index` section) strictly under 250 tokens; include Stack & Versions, Directory Map, Test/Lint Commands, Hard Constraints,
   - an empty `## ADR Index` section, `Work Dir:`, empty `## Preferences` after it. ADR Index growth is exempt from this budget.
   - New setup (root or child): record `Work Dir: .axis/work` (relative to `<axis_root>`).
   - Leave existing context unchanged, incl. existing `Work Dir:` value.
5. **Create Glossary:** Create `<axis_root>/.axis/GLOSSARY.md` only if missing.
   - Seed 5-10 core domain terms visible in selected repo (omit generic terms).
   - Format: `- **Term:** 1-sentence definition. *Avoid: synonyms*`.
   - Always include `- **ADR index:** One-line-per-ADR index in context.md used to select relevant ADRs. *Avoid: ADR list, ADR catalog*`.
   - Always include `- **Explicit selection:** User-named resolved path in this chat (handoff block's bare `/ax-code` + path line counts) or a selection-question pick. *Avoid: mentioned path, implied selection*`.
6. **Status Script:** Sync `<axis_root>/.axis/axis.mjs` with sibling `axis.mjs` beside SKILL.md.
   - Sibling missing/unreadable -> stop, report exact expected path and earlier writes; never invent content.
   - Missing target -> copy sibling verbatim, report `CREATED`.
   - Existing target -> normalize compare `\r\n` -> `\n`; match -> no prompt, `SKIPPED`.
   - `axis-sync=update` / `Update axis.mjs*` -> bundle sibling verbatim, `UPDATED` (error -> stop, report path/error); remember -> `axis-sync=update`.
   - Differ at `ask` -> summary + `Update axis.mjs and remember (Recommended)`, `Update axis.mjs (once)`, `Keep existing and remember`, `Show diff`.
   - `Show diff` -> print unified diff, re-ask same list with `Keep existing (once)` replacing `Show diff`.
   - Host cap <4 -> drop remember variants first: `Update axis.mjs (Recommended)`, `Show diff`, `Keep existing` (after diff: minus `Show diff`); always/never writes.
   - `axis-sync=keep` / `Keep existing*` or unanswered -> local copy, `SKIPPED`; remember -> `axis-sync=keep`.
7. **ADR Guide:** Sync `<axis_root>/docs/adr/README.md` with ADR template below.
   - Missing target -> bundle create from template below, report `CREATED`.
   - Existing target -> same normalize compare as step 6; match -> no prompt, `SKIPPED`.
   - Differ -> summary + `Update ADR README (Recommended)`, `Show diff`, `Keep existing`.
   - `Show diff` -> print unified diff, re-ask `Update ADR README (Recommended)` / `Keep existing`.
   - `Update ADR README` -> bundle template verbatim, `UPDATED` (write error -> stop, report path/error).
   - `Keep existing` or unanswered -> untouched, `SKIPPED`, continue setup.
8. **Work Directory:** Preserve existing `Work Dir:` value; absolute as-is, relative paths from `<axis_root>`.
   - Absent -> `<axis_root>/.axis/work`.
   - Bundle directory creation (`CREATED DIR <path>`).
   - `<axis_root>` inside a Git repository:
   - Probe mismatch -> report exact check-ignore commands/exits, offer `.gitignore` revert, never claim tracked.
     - Shared files: check `git -C <axis_root> check-ignore -q -- .axis/context.md` (exit 0 = ignored, 1 = not ignored; other -> report exact command/exit, continue without asking).
       - Ignored -> say plainly `context.md`/`GLOSSARY.md`/`axis.mjs` stay uncommitted and unshared with team until tracked; ask `Add gitignore exception for shared AXIS files (Recommended)`, `Leave shared AXIS files ignored`.
         Declined/unanswered -> write nothing; uncommitted/unshared message stands; continue setup.
       - Exception chosen -> bundle exact proposed `.gitignore` diff, fixed order: `!.axis/`, `/.axis/*`, `!.axis/context.md`, `!.axis/GLOSSARY.md`, `!.axis/axis.mjs`.
       - After bundle write (5), verify: `git -C <axis_root> check-ignore -q -- .axis/context.md` and `-- .axis/axis.mjs` exit 1, and `git -C <axis_root> check-ignore -q -- <work_dir>/probe` exits 0 (work not opted in yet; later work opt-in re-probes).
     - Work dir: `<work_dir>` outside `.axis/` -> say work-dir exception unavailable there, continue setup. Under `.axis/` -> check `git -C <axis_root> check-ignore -q -- <work_dir>` (same exit handling).
       - Ignored -> say plainly briefs/plans under `<work_dir>` stay uncommitted until tracked or shared otherwise; ask `Leave work dir ignored (Recommended)`, `Add gitignore exception so work is tracked`.
       - Work exception chosen -> bundle exact diff (appended at end of `.gitignore`): `!.axis/`, `/.axis/*` only if shared-files block not already written, then `!.axis/work/`, `!.axis/work/**`;
         deeper work dirs: pair each intermediate negation with blanket re-ignore: `!.axis/<a>/`, `/.axis/<a>/*`, `!.axis/<a>/<b>/`, `/.axis/<a>/<b>/*`, then
         `!.axis/<work_rel>/`, `!.axis/<work_rel>/**`; immediate re-ignore keeps non-work siblings ignored.
       - After bundle write (5), verify `git -C <axis_root> check-ignore -q -- <work_dir>/probe` exits 1.
   - A `<axis_root>` inside no Git work tree leaves `.axis/` (including work dir) and `docs/adr/` unversioned from this folder; say so plainly; never claim committability.
9. **AGENTS.md (Bundled):** Write no AGENTS.md until bundle approval of exact proposed diff.
   - Bundle complete diff per target: create `<axis_root>/AGENTS.md` if missing or update AXIS block; child repo -> also workspace-root `AGENTS.md` if missing or block needs update.
   - Host pointers (same bundle): beside each target above (incl. workspace-root target),
     if `CLAUDE.md` exists there without a line equal to `@AGENTS.md`, include one appended final line `@AGENTS.md` in shown diff (newline first if needed);
     if `GEMINI.md` exists there without the exact pointer sentence, include one appended final line `Read and follow the instructions in AGENTS.md in this directory.` (newline first if needed).
   - Pointer files that do not exist are not created; denial leaves them byte-unchanged; step 10 reports each pointer target SKIPPED (denial prints these instead).
   - Add these AGENTS.md/pointer diffs to bundle before asking.
   - If approved, apply exactly as shown:
     - Replace only content between valid AXIS markers.
     - Markers absent -> append complete marked block.
     - Repeat must not add another block.
     - Make AXIS paths relative to AGENTS.md.
   - Denied/unanswered follows bundle denial rule.
   - If malformed-marker repair approved in step 3, shown diff covers only remaining block write.
10. **Report & Handoff:** Print 1-line status per touched file (`CREATED` / `UPDATED` / `SKIPPED`) with path.
   - Determine calling skill: skill auto-loaded ax-init, if any (direct: none; unidentifiable: unknown).
   - `auto-continue=on` -> load `<caller>` (known) or `ax-grill` (direct) via §Skill loading, unasked (`Preference applied: auto-continue=on`); unknown asks which skill.
   - At `ask`, known/direct gain `and remember auto-continue` if cap allows (saves `auto-continue=on`).
   - Known caller: ask *"AXIS is initialized. Continue with `<caller>` in this chat?"* (Options: `Continue with <caller> in this chat (Recommended)`,
     `Continue with ax-grill in this chat`, `Stop here`; if `<caller>` is ax-grill omit duplicate option).
   - Continue with `<caller>` (or `ax-grill` when chosen) -> load `<caller>`/`ax-grill` via §Skill loading; it re-runs Locate/selection from top; never ask user to re-run.
   - Direct invocation: ask with `ax-grill` caller (Options: `Continue with ax-grill in this chat (Recommended)`, `Stop here`).
   - Unknown caller: ask *"AXIS is initialized. Which skill should continue?"* (Options: `Continue with ax-grill in this chat (Recommended)`, `Continue with ax-plan in this chat`,
     `Continue with ax-resolve in this chat`, `Continue with ax-code in this chat`, `Continue with ax-review in this chat`, `Stop here`); load chosen via §Skill loading.
   - Reload loop: caller auto-loads ax-init for same missing target -> stop, report exact missing path/root mismatch.
   - On `Stop here`, end.

## Templates

### `docs/adr/README.md`
Source of truth: docs/adr/README.md — keep copy below in sync.
# Architectural Decision Records

Create an ADR (`NNNN-short-title.md`) ONLY when a decision meets ALL 3 criteria:
1. Hard to reverse.
2. Surprising to a future reader without context.
3. Involves a real trade-off between viable alternatives.

Template: `# NNNN: <Title>` / `Status:` / `Context:` (2 lines) / `Decision:` (2 lines) / `Consequences:` (bullets).

### `AGENTS.md` Block
Use `<axis_path>` as the chosen AXIS location relative to the AGENTS.md being updated (omit prefix when identical).
<!-- AXIS:START -->
## AXIS Workflow
- Read `<axis_path>/.axis/context.md` and `<axis_path>/.axis/GLOSSARY.md`; use the ADR Index in `<axis_path>/.axis/context.md` to select files under `<axis_path>/docs/adr/`.
- For non-trivial work, follow: `ax-grill` -> `ax-plan` -> `ax-resolve` -> `ax-code` -> `ax-review`.
- Never write implementation code during `ax-grill`, `ax-plan`, or `ax-resolve`.
<!-- AXIS:END -->
