<!-- AXIS:START -->
## AXIS Workflow
- Read `.axis/context.md` and `.axis/GLOSSARY.md`; select ADRs/glossary via axis.mjs adr/glossary CLI (stale index -> refresh first per shared.md §Locate).
- For non-trivial work, follow: `ax-grill` -> `ax-plan` -> `ax-resolve` -> `ax-code` -> `ax-review`.
- Never write implementation code during `ax-grill`, `ax-plan`, or `ax-resolve`.
<!-- AXIS:END -->

## Repository Facts
- Static skill repo: Markdown skills in `.agents/skills/*/SKILL.md` plus EN/TR HTML guides. No package manifest or external linter; repo-local `tests/lint-lines.mjs` runs in CI. CI (`.github/workflows/test.yml`) runs the Node.js built-in test runner on push/PR.
- Test: `node --test tests/*.test.mjs`
- Single test: `node --test --test-name-pattern="<name>" tests/*.test.mjs`
- `.gitignore` is an allowlist (`/*` plus negations): unlisted files stay untracked. `AGENTS.md` is tracked via `!/AGENTS.md` negation; `.axis/` is currently ignored; `docs/adr/*.md` is tracked via explicit negations. Add explicit `!` entries before expecting Git to track other new files.
- Tests enforce exactly seven skill dirs (`ax-code`, `ax-fix`, `ax-grill`, `ax-init`, `ax-plan`, `ax-resolve`, `ax-review`); adding a dir under `.agents/skills` fails. `ax-fix` is self-contained: no `references/detail.md`.
- Six SKILL.md files carry `## Compact Rules`; `ax-fix` is self-contained (no Compact Rules/detail, no warn); a missing `references/detail.md` warns and continues.
- ax-review runs a bounded post-review learning loop controlled by `learning-loop: ask|on|off`; proposals are approval-only.
- Resolve audit and round-1 plan review fan out across fresh subagents with merged records; hosts without parallel subagents run groups sequentially.
- Eval harness: `node scripts/eval.mjs --validate` validates `evals/tasks/*.json`; with `AXIS_EVAL_CMD` set, `--mode axis|free` isolated runs report success/axisUsed/rework/token/stuck/duration.
- Skill frontmatter: `---` first line, closes within 10 lines, `name` equals dir, one-line `description` matching `Use when ... . Do NOT use when ...(...).` with exactly one `Do NOT use when` and per-skill negative pin tokens (`each skill has valid frontmatter` test, `negativePins` map `tests/skills.test.mjs:160-168`); no skill sets `disable-model-invocation: true`.
- `.gitattributes` pins LF (`text eol=lf`) for `*.md`, `*.mjs`, `*.html`, `*.json`, `.gitignore` (negated via `!/.gitattributes` in `.gitignore`); `tests/guides.test.mjs` pins those rules and checks 10 listed target files are CRLF-free (`\r\n` absence only).
- Tests pin README heading order, exact `npx skills` install/update lines, MIT `LICENSE` first line, and EN/TR guide parity (both guides carry update commands; no sentence pairs all/every/tüm skills with a flagged/marked/update claim).
- Test scans skill files, `.gitignore`, `README.md`, `LICENSE`, both HTML guides, `docs/adr/*.md`, `docs/examples/**`, `tests/*.mjs` (including itself), `guide-src/template.html`,
  `guide-src/strings.en.json`, `guide-src/strings.tr.json`, `scripts/build-guides.mjs`, `scripts/eval.mjs`, `evals/tasks/**`, `assets/axis-workflow.svg`, `.gitattributes`, `.github/workflows/test.yml`, and every `git ls-files` filename for forbidden identifiers (digest-only, not enumerable).
  Keep personal/employer identifiers and local paths out of those files. `AGENTS.md` contents not scanned (its tracked filename is); `.axis/` ignored/unscanned; `docs/adr/*.md` scanned.
- Some phrases in `ax-plan`, `ax-code`, `ax-review` SKILL.md asserted verbatim by tests; re-run tests after editing skills.
- Loose dated `01-YYYY-MM-DD-*.md`/`02-YYYY-MM-DD-*.md` artifacts stay discoverable without renaming; `axis.mjs adr-refresh <axisRoot>` rebuilds the `## ADR Index` section.
- Keep the AXIS START/END markers intact and unique (never re-quote their literal HTML form); AXIS edits go only between them.
- Every commit that changes `axis.mjs` (canonical or local copy) gets a version bump of `AXIS_VERSION`, a `CHANGELOG.md` entry, a git tag, and a GitHub Release in the same change — `doctor --check-upstream` only ever sees tagged releases.

