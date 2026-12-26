# 0030: Host-adaptive skill loading and sync path resolution
Status: Accepted
Context: Skills mandated same-chat transitions "via the skill tool", but several README-compatible hosts (Cursor, Codex, Gemini CLI, Antigravity) expose no tool of that exact name or function, stalling transitions and zero-match ax-init auto-loads.
The axis.mjs sync check relied on the `../ax-init/axis.mjs` sibling-relative path and silently skipped when unresolvable, so canonical updates could silently never reach the user.
Decision: Same-chat loading becomes a fallback chain: host skill tool where available, else the host's equivalent skill-loading mechanism, else read `<skill>/SKILL.md` from the installed skills directory and adopt it; when none exists, print the handoff block instead of forcing a load. Slashless handoff wording follows the same chain.
Canonical axis.mjs (and shared.md) resolution tries, in order: sibling-relative to the active skill file, `<axis_root>/.agents/skills/ax-init/...`, then `~/.agents/skills/ax-init/...`; first existing wins, and total failure warns visibly once per chat with the tried paths instead of skipping silently.
Consequences:
- Transitions and auto-init work across the documented hosts without a literal `skill` tool; behavior on skill-tool hosts is unchanged.
- Sync checks survive agents that do not know their own installed directory, and a genuinely missing canonical file is now visible instead of silently stale.
- README supported-environments and both guides describe the host-adaptive behavior; the resolved candidate is announced when not the first try.
