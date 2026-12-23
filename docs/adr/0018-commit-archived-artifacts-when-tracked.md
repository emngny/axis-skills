# 0018: Commit tracked archived artifacts in ax-review

Status: Accepted

Context: After `ax-review` step 5 runs `axis.mjs archive` to move a DONE brief and its plans into `<work_dir>/archive/`, step 6 only checked `<plan-path>` via `git ls-files --error-unmatch`. Repositories tracking `<work_dir>` were left with deleted briefs/sibling plans and untracked `archive/*` destinations outside the commit.

Decision: In the Git repository containing `<axis_root>`, check every archived artifact's original path (`plan`, linked `brief`, listed sibling plans, or S brief) via `git -C <repo> ls-files --error-unmatch -- <old-path>`. When tracked, include `<old-path>` in `in-scope paths`, and also include `<archive-path>` unless `git -C <repo> check-ignore -q -- <archive-path>` exits 0 (in which case ax-review asks the user before commit whether tracked old paths are committed as deletions while the ignored destination stays uncommitted, and notes the outcome in the report).

Consequences:
- Repositories that version `<work_dir>` get clean, atomic commits of both code and archived brief/plan moves. When the archive destination is ignored, the user may instead commit tracked deletions only, with the ignored destination left uncommitted.
- Repositories that gitignore `<work_dir>` or `archive/` never commit ignored or untracked artifact files unexpectedly.
