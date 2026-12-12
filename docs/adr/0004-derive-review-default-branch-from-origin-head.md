# 0004: Derive review default branch from origin HEAD
Status: Accepted

Context: Full-branch review hard-coded `refs/heads/main`, wrong or friction on master/trunk repos.
ax-review needs to select correct default branch reliably without unnecessary user input.

Decision: ax-review derives branch from `refs/remotes/origin/HEAD` (local branch preferred, else remote-tracking),
falls back to main, asks only at chain end; explicit plan `Branch:` rows win.

Consequences:
- Fewer wrong-base reviews and questions.
- Stale `origin/HEAD` mitigated by validation + fallback.
- Non-origin remotes ignored by design.
