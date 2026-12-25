# 0026: Track shared AXIS files, work dir opt-in
Status: Accepted
Context: ax-init Step 8 offered a `.gitignore` exception tracking only the temporary `<work_dir>` subtree, while the persistent shared files `.axis/context.md`, `.axis/GLOSSARY.md`, and `.axis/axis.mjs` stayed ignored.
Team-shared configuration therefore needed manual un-ignoring, while per-task briefs/plans were recommended for tracking and added work noise to Git.
Decision: Offer a shared-files exception first and mark it `(Recommended)`, with fixed pattern order `!.axis/` -> blanket ignore -> per-file negations for `context.md`, `GLOSSARY.md`, `axis.mjs`; work-dir tracking becomes a separate opt-in with `Leave work dir ignored (Recommended)`.
Post-write `git check-ignore` probes verify the shared exceptions (exit 1) and that the work dir stays ignored until opted in (exit 0), reporting exact commands/exits and offering revert on mismatch.
Consequences:
- Teams share AXIS config by default after init approval; work noise stays out of Git unless opted in.
- Allowlist-style `.gitignore` repos need the parent re-inclusion `!.axis/` before the blanket ignore and per-file negations.
- Declining the shared-files offer leaves the shared files uncommitted and unshared; setup continues without writing.
