# 0017: Auto-discover eligible LOCKED S briefs

Status: Accepted

Context: `ax-code` recommends starting a fresh chat for `ax-review`, yet both skills only enumerated dated `02-...-plan.md` files. Without pasting the exact brief path, fresh chats missed `LOCKED` S briefs and routed users back to `/ax-plan` or `/ax-grill`.

Decision: Include eligible `LOCKED` S briefs (`01-YYYY-MM-DD-<topic>-brief.md` in `<work_dir>` root, `archive/` excluded, `**Status:** LOCKED`, `**Size:** S` or `**Size:** S (approved exception)`, `## Implementation Steps`, zero `**Plan:**` lines) in the same candidate pool as `READY` plans in `ax-code` and `READY_FOR_REVIEW` plans in `ax-review`. Preserve existing explicit-selection and invalid-path stop rules unchanged.

Consequences:
- Fresh-chat `/ax-code` and `/ax-review` runs automatically find a lone eligible `LOCKED` S brief without requiring copy-pasted paths.
- Multiple candidates (plans and/or S briefs) still require explicit user selection with `None—provide an exact path (Recommended)`.
- The multi-condition filter prevents `M`/`L` briefs, planned briefs, or archived files from being picked up as S work.
