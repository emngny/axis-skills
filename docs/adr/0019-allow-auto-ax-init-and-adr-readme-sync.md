# 0019: Allow Auto-Invoked ax-init and Approval-Gated ADR README Sync
Status: Accepted
Context: `ax-init` carried `disable-model-invocation: true`, so workflow skills had to stop and ask the user to run `/ax-init` manually when `.axis/context.md` or `.axis/axis.mjs` was missing. `ax-init` also skipped existing `docs/adr/README.md` files even when the template changed.
Decision: Remove `disable-model-invocation: true` from `ax-init`, update all five `Locate AXIS` blocks and missing-`axis.mjs` checks to load `ax-init` via the `skill` tool (while still stopping on nonzero exit from an existing `axis.mjs`), and add approval-gated `docs/adr/README.md` sync mirroring `axis.mjs` sync. Create-if-missing writes (context, GLOSSARY, axis.mjs, ADR README, work dir) now require one confirmation gate listing only the missing targets; Cancel writes nothing and stops the run.
Consequences:
- Agents can recover automatically from missing `.axis/context.md` or `.axis/axis.mjs` without manual handoffs.
- Existing `docs/adr/README.md` drift is surfaced with `Update ADR README (Recommended)` / `Show diff` / `Keep existing` rather than left stale.
- `.axis/context.md` and `.axis/GLOSSARY.md` remain untouched on re-init.
- Existing `axis.mjs` nonzero exits still halt execution and report exact path/command/exit.
