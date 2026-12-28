# 0038: Supersede ADR-0028 grill size-triage clause
Status: Accepted
Context: ADR-0028 included a `grill size-triage default` preference in its core set, but that key was never read by any skill and was removed on 2026-12-28
(commit `54866e4`, DONE brief `01-2026-12-28-remove-dead-grill-triage-preference-brief.md`) because size is derived at lock.
Decision: The ADR-0028 `grill size-triage default` clause is superseded and removed; the persistent-preference core set is the remaining five keys (`axis-sync`, `review-scope`, `commit`, `push-default-branch`, `auto-continue`),
and size is always derived at lock, never stored as a preference.
Consequences:
- ADR-0028 stays unchanged as history except for this superseded clause.
- An old local `grill-triage` key is unknown and follows the `ask` path, with no migration.
- No skill behavior changes.
