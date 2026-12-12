# 0006: Stop on invalid explicit selection instead of falling back to listing
Status: Accepted

Context:
Invalid explicit brief/plan selections silently fell back to candidate listing in four skills.
ax-grill resume / ax-plan repoint could strand or orphan linked plans.

Decision:
Invalid explicit selection stops and reports with no listing fallback.
Brief-plan links are preserved or stop-and-ask, never silently overwritten.

Consequences:
- Typos cost one round-trip instead of risking wrong-plan work/DONE.
- Mirrors ADR 0002's never-overwrite precedent for ax-plan.
