# 0029: Deduplicate shared skill blocks under ax-init
Status: Accepted
Context: Four of six skills sat within 41B of their byte caps (ax-review 1B), forcing telegraphic cross-reference compression, while identical Locate blocks (1646B x5), near-identical axis-sync gate prose (~1KB each), and adversarial-audit criteria duplicated roughly 12KB across skills.
In chained M/L flows (grill -> plan -> resolve -> code in one chat) about 62-80KB accumulated, including mutually contradictory stage gates (three skills forbid writing code, the next mandates it) with no precedence rule anywhere.
Decision: Move the shared blocks (Locate AXIS text, axis-sync gate contract, adversarial-audit core) into `.agents/skills/ax-init/shared.md`, read once per chat on first need and reused by later skills in the chain; each skill keeps a ~300B embedded mini-Locate fallback so single-skill installs still work. Byte limits stay unchanged and skills shrink; no decompression round.
Every skill gains one stage-precedence line: while this skill is active, its rules supersede same-chat rules from earlier stage skills, and its stage gates stop applying when the next skill loads.
Consequences:
- ADR-0021's self-contained Locate decision is amended: standalone operation survives via the mini fallback, but the full Locate text now lives in one shared file, which becomes a new sync surface pinned by tests.
- Chained-load context drops by roughly the duplicated volume; contradictory NEVER gates remain but are explicitly stage-scoped by the precedence line.
- Telegraphic compressions already in the skills stay (shrink-only decision); decompressing them is future work funded by the freed headroom.
