# Changelog

## 0.1.0

- Current AXIS workflow skill set: `ax-init`, `ax-grill`, `ax-plan`, `ax-resolve`, `ax-code`, `ax-review`, and `ax-fix`.
- `axis.mjs` CLI: status transitions, discovery, selection, ADR/glossary lookup, ADR index refresh, sync diff, and read-only `doctor` diagnosis.
- Read-only upstream update check via `doctor --check-upstream` with a 24h `.axis/update-check.json` cache and boundary update notices controlled by `axis-update: ask|off`.
- Single installed-version constant reported by `doctor` output and JSON.
