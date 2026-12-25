## Locate
- Collect `.axis/context.md` matches: current folder, every ancestor to filesystem root, immediate child Git repos (`.git` file/dir); deduplicate.
- 1 match -> `<axis_root>`. Multiple -> ask exact path, mark nearest-to-current-folder `(Recommended)` (self, ancestors upward, children); wait.
- `<axis_root>` already resolved earlier in this chat and still present -> reuse it; do not re-ask.
  Question canceled or dismissed -> stop: no location selected, modify no files. Zero matches -> load `ax-init` via §Skill loading and initialize.
- Preferences: read `## Preferences` in `.axis/context.md`; stored key applies unasked (announce); absent/unknown -> ask; remember-variant writes per ax-init.
- Read `<axis_root>/.axis/context.md` and `<axis_root>/.axis/GLOSSARY.md`.
- ADRs: use `## ADR Index` in `context.md` (1 line/ADR: path — title [keywords]); read matching ADRs in full (when relevance is uncertain, read it).
- Missing index -> generate it on this call in memory from `docs/adr/NNNN-*.md`. If index line count differs from file count -> refresh (add missing, drop stale) before selecting. Malformed/missing file -> fall back to reading all ADRs.
- In memory only here: only `ax-init` creates the section; `ax-grill` (when recording an ADR) and `ax-code` (when creating a planned ADR) append to it (creating if absent), never rewriting existing lines.
- `Work Dir:`: preserve value (absolute as-is, relative from `<axis_root>`, absent -> `<axis_root>/.axis/work`) as `<work_dir>`.
- Stored **Brief:**/**Plan:** links are filenames only inside `<work_dir>` root; date/topic and inside-`<work_dir>` checks unchanged.

## Sync gate
- Once per chat per unchanged local/sibling pair, run the skill's `node <sibling-path> sync --diff <axis_root>/.axis/axis.mjs <sibling-path>` (`<sibling-path>` = sibling `axis.mjs`; skip silently if missing/unreadable; exit `0` = `MATCH`, no prompt/write).
- `axis-sync`: `update` -> write sibling verbatim unasked (`Preference applied: axis-sync=update`; error -> stop, report path/error); `keep` -> local copy unasked.
- Exit `3` at `ask` -> short summary + `Update axis.mjs and remember (Recommended)`, `Update axis.mjs (once)`, `Keep existing and remember`, `Show diff`;
  `Show diff` prints unified diff, re-asks the same option list with `Keep existing (once)` replacing `Show diff`.
- Cap <4 -> drop remember variants (`Update axis.mjs (Recommended)`, `Show diff`, `Keep existing`; diff: `Update axis.mjs (Recommended)` / `Keep existing`); always/never writes.
- Update -> write sibling verbatim; keep/unanswered -> local copy (no re-prompt). Remember saves `axis-sync=update|keep` (`Preference saved: <key>=<value>`); one-off writes nothing. Earlier chat decision -> reuse; pair changed -> re-ask.

## Adversarial audit
- Inline audit is adversarial: before READY/PASSED/DONE, the record must contain a devil's-advocate section.
- Count record lines with file:line + outcome (finding/clear); headings alone do not count.
- At least 2 counted challenges, from at least 2 different categories: boundary value, error path, test gap, broken assumption, scope leak, skipped step, half-specified contract, fake-green test, missed change source.
- Adversarial section missing/short -> incomplete (skill reports its status label: ax-resolve `RESOLVE INCOMPLETE, keep DRAFT`; ax-review `REVIEW INCOMPLETE`).

## Skill loading
- Load `<name>` same chat in order: (1) host `skill` tool if available; (2) host equivalent skill-loading mechanism (invoke by skill name); (3) read installed `<skills_dir>/<name>/SKILL.md` trying project `.agents/skills/` then `~/.agents/skills/`, and adopt it as the active skill; (4) none available -> print handoff block (new chat: load `<name>`, give `<path>`) and stop the chain.
- Announce when step (2), (3) or (4) is used: `Skill loading fallback: <name> via <step>`.
