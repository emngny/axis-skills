# 0007: Close ADR and test blind spots
Status: Accepted

Context:
New ADRs were silently gitignored when per-file whitelist lines were forgotten, as happened to 0001.
Several tests false-passed: Set-deduped tab ids, any-owner install regex, dead conditional context check, and bypassable all-skills phrases.

Decision:
One `!/docs/adr/*.md` glob plus a directory-enumerating check-ignore test replaces per-file lines.
Privacy scan covers all on-disk `docs/adr/*.md`, install owner is pinned, tab test compares sorted arrays with exactly-one-active, and context assertion is deleted.

Consequences:
- Forgetting a whitelist line can no longer silently lose an ADR.
- Strict allowlist is loosened to all `.md`; non-`.md` strays remain ignored.
