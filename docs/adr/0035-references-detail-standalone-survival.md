# 0035: Standalone survival via references/detail.md
Status: Accepted
Context: ADR-0029 kept standalone skill survival through embedded mini-Locate and self-contained skill text. Splitting skill bodies into references/detail.md inverts that assumption: a copied skill directory without references/detail.md silently loses gate, workflow, and template rules.
Each SKILL.md now keeps must-stay lines plus exact detail pointers, and skill loading step 3 reads those pointers after SKILL.md.
Decision: SKILL.md stays the must-stay skeleton and points to references/detail.md; a missing detail file stops the skill and reports the absolute path <skills_dir>/<name>/references/detail.md instead of falling back to an embedded summary.
Lazy detail reads were verified only on OpenCode 2.6.7 (spike); other hosts may preload or copy skill files differently.
Consequences:
- ADR-0029's standalone survival assumption is inverted: installs and copies must include references/detail.md, and a missing file is a hard stop with its absolute path.
- Guides, README, and .gitignore document references/detail.md beside SKILL.md for all six skills.
