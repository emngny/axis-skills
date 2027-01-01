# axis-skills

<p align="center"><img src="assets/axis-logo.png" alt="AXIS logo" width="180"></p>

![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg) ![Skills](https://img.shields.io/badge/skills-7-brightgreen.svg)

![OpenCode](https://img.shields.io/badge/OpenCode-tested-0DB3A3?style=flat-square) ![Claude Code](https://img.shields.io/badge/Claude_Code-compatible-1E1D42?style=flat-square) ![Cursor](https://img.shields.io/badge/Cursor-compatible-1E1D42?style=flat-square) ![Codex](https://img.shields.io/badge/Codex-compatible-1E1D42?style=flat-square) ![Gemini CLI](https://img.shields.io/badge/Gemini_CLI-compatible-1E1D42?style=flat-square) ![Antigravity](https://img.shields.io/badge/Antigravity-compatible-1E1D42?style=flat-square)

AXIS is a focused workflow of seven agent skills that take a task from ambiguity to reviewed code — without dragging chat history along. Each full-flow step writes an explicit file the next step reads, enforces legal status transitions via `axis.mjs` (except `complete` rollup `PLANNED` -> `DONE`), and recommends fresh chats by task size between heavy phases so agents stay sharp, predictable, and easy to audit.

<p align="center"><img src="assets/axis-demo.gif" alt="AXIS workflow demo" width="840"></p>

## Workflow

<p align="center"><img src="assets/axis-workflow.svg" alt="AXIS workflow diagram" width="100%"></p>

ax-grill -> ax-plan -> ax-resolve -> ax-code -> ax-review
Trivial fix: /ax-fix (<=3 files, <=4 steps, no artifacts).

| Situation | Command |
| :--- | :--- |
| Trivial fix (<=3 files, <=4 steps) | `/ax-fix` |
| New task or ambiguous requirements | `/ax-grill` |
| Brief is `LOCKED`, or `PLANNED` and missing sub-plans | `/ax-plan` |
| `DRAFT` plan needs pre-code audit | `/ax-resolve` |
| Plan is `READY`, S brief is `LOCKED`, or resume `IN_PROGRESS` | `/ax-code` |
| Implementation is `READY_FOR_REVIEW` | `/ax-review` |

`PLANNED` briefs may gain missing sub-plans via `/ax-plan`; `IN_PROGRESS` briefs reset to `LOCKED` only via `/ax-code` recovery prompts (or S-bounds full-flow); no path downgrades `PLANNED` to `LOCKED`. A `READY_FOR_REVIEW` S brief missing `## Implementation Steps` routes to `/ax-grill` without a status change, and `IN_PROGRESS` S briefs only offer recovery prompts (resume, reset to `LOCKED`, or stop).

Sample outputs: [example-brief.md](docs/examples/example-brief.md) · [example-plan.md](docs/examples/example-plan.md)

## Install

```sh
npx skills add emngny/axis-skills
```

Full guide: [EN](https://emngny.github.io/axis-skills/axis-howto.en.html) · [TR](https://emngny.github.io/axis-skills/axis-howto.tr.html)

## Quick Start

1. Run `/ax-init` in your repository (or let `/ax-grill` trigger it automatically). `/ax-init` shows one bundled diff per target and writes nothing until you approve it.
2. Run `/ax-grill` to clarify requirements and lock a brief.
3. Anytime you forget the next step, check status with:

```sh
node .axis/axis.mjs next .axis/work
```

The same `axis.mjs` CLI also exposes commands including `discover`, `select`, `set-status`, `complete`, `archive`, and `adr-refresh`.
`node .axis/axis.mjs doctor [--json] [--check-upstream] [startDir]` read-only: version + checks (skills present, local `axis.mjs` drift vs canonical, required commands, ADR-index staleness), exit 0 pass, 1 fail, 2 on bad arguments. Core writes nothing; `--check-upstream` writes only `.axis/update-check.json` cache, prints `ok upstream: ... skipped` offline/no-release; core exit unaffected.
For a trivial fix (<=3 files, <=4 steps), run `/ax-fix`; it needs no init or artifacts.

## Update

```sh
npx skills update --source emngny/axis-skills -p
npx skills update --source emngny/axis-skills -g
```

`--source emngny/axis-skills` limits the update to AXIS skills. `-p` updates project-scoped skills; `-g` updates global skills. Updates only work for skills installed with `npx skills add emngny/axis-skills`; manually copied files are not tracked and will not update.

Run `node .axis/axis.mjs doctor --check-upstream` to check whether a newer release exists. Boundary update notices use the same check with the 24h cache and ask once; choosing Update now shows the exact update command first, then runs it; `axis-update: off` silences them.

## Supported environments

- Hosts with subagent tools delegate token-heavy reading/search/verification and plan reviews to a subagent; inline exceptions include `READY_FOR_REVIEW` S-brief inspection, `/ax-resolve` Audit again re-audits, `/ax-review` fix-loop re-reviews (except L-plan round 2, which is delegated), and fallback to inline adversarial audit after a subagent error. No `PASSED` or `DONE` without an inspection record, subagent or inline.
- Hosts without a subagent tool still complete the flow: inspection runs inline, and the inspection record remains mandatory. Inline audits additionally require a devil's-advocate section in the record (at least 2 file:line-referenced challenges from different categories) before `READY`, `PASSED`, or `DONE`.
- Resolve audit and round-1 plan inspection fan out across independent fresh subagents — 2 resolve groups; 3 review groups, plus conditional group D when risk-paths matches changed paths (including auth, schema, migrations, `.github`, payment, crypto, secrets, tokens, lockfiles) — with merged mandatory records; hosts without parallel subagents run groups sequentially; group D re-runs while D-originated MEDIUM+ findings stay open.
- Optional host capabilities (subagents, parallel calls, model override, native questions, slash commands) degrade via existing fallbacks.
- Hosts without a native question tool fall back to plain-text questions.
- Skill loading is host-adaptive: the host `skill` tool when available, then the host's equivalent skill-loading mechanism, then reading the installed `SKILL.md` under project `.agents/skills/` or global `~/.agents/skills/`, then a printed handoff block fallback. Six `SKILL.md` files carry compact rules and a compact shared fallback; `ax-fix` is self-contained with neither; `references/detail.md` is optional depth, loaded section-by-section by heading when a detail pointer is followed via `axis.mjs detail <path> <heading>`, so hosts that preload only `SKILL.md` still complete the flow.
- Sync resolves the canonical `axis.mjs` and `shared.md` in shared §Sync gate order: sibling-relative `../ax-init/`, then project and global host skill directories (15 candidates; `<axis_root>/.agents/skills/ax-init/` and `~/.agents/skills/ax-init/` among them, shared.md authoritative); a non-sibling winner is announced (`Canonical <file> resolved via <path>`), and total failure warns once per chat with `sync check skipped: canonical axis.mjs not found` plus tried paths.
- Node.js is required for `axis.mjs` status transitions and archiving, and for the test suite; git is required for review bases and diff collection.
- Review completion runs a bounded learning loop under `learning-loop: ask|on|off`: current findings plus the last 10 archived Decisions rows are scanned; >=2 repeats yield at most 2 approval-only glossary/ADR candidates.
- Loose dated 01-/02- files stay discoverable without renaming; stale ADR indexes refresh with adr-refresh.
- Evaluation harness: `node scripts/eval.mjs --validate` checks the 13-task pack offline; with `AXIS_EVAL_CMD` set, `--mode axis|free` runs isolated tasks and reports success, axisUsed, rework, tokens, stuck, and duration (flags: `--task`, `--out`, `--keep`, `--timeout`). Real runs are local/manual only (no CI execution). Token accounting: the operator's `AXIS_EVAL_CMD` wrapper may write `eval-usage.json` (`{"inputTokens":int,"outputTokens":int}`) into the workdir; the harness reads it after the agent exits and never parses agent stdout. Valid usage yields `tokenSource: "host"` and `usageTokens`; missing/invalid usage falls back to `tokenSource: "estimate"`, `usageTokens: null`, with the word-count `estTokens` shown with a `~` marker. `skillLoadTokens` separately reports the seeded-environment cost (`Math.round(words*1.3)` over the pre-agent `.agents/skills/` snapshot; 0 in free mode). Three `degrade-*` tasks probe missing-file degradation (`setup.remove`) in axis mode.

## Skills

| Skill | What it does |
| :--- | :--- |
| `ax-init` | Set up AXIS in a chosen root. |
| `ax-grill` | Clarify a brief from requirements. |
| `ax-plan` | Turn an approved brief into a self-contained execution plan. |
| `ax-resolve` | Audit a draft plan, resolve gaps, mark READY. |
| `ax-code` | Implement a READY plan or locked S brief with its required tests and verification. |
| `ax-review` | Review changes against plan and brief. |
| `ax-fix` | Apply a trivial fix (<=3 files, <=4 steps) with verification and no brief or plan. |

## What we did well

- **Implementation waits for READY** — `/ax-code` starts only from a `Status: READY` plan or an eligible `LOCKED` S brief; explicitly selected `IN_PROGRESS` work can resume with READY provenance, while recovery-only records prompt to resume or reset `IN_PROGRESS` S briefs and empty records route through dated brief candidates to `/ax-grill` or `/ax-plan` (`.agents/skills/ax-code/SKILL.md`).
- **Size-based fresh-chat handoffs** — `S` briefs continue in the same chat through `/ax-review`. `M` work (<=5 files, <=8 steps) keeps `ax-plan`, `ax-resolve`, and `ax-code` in one chat and recommends a fresh chat before `/ax-review`. `L` plans recommend a fresh chat after `/ax-resolve` and after `/ax-code`, printing a copy-pasteable handoff block (`.agents/skills/ax-resolve/SKILL.md`, `.agents/skills/ax-code/SKILL.md`).
- **Safe, atomic archiving** — `/ax-review` runs `axis.mjs complete` to mark `DONE` and archive on rollup (or for an S brief); `axis.mjs archive` moves an already-`DONE` chain after verifying the full chain is `DONE` and checking for `archive/` collisions before moving a single file.
- **Commit and push guards** — at a `DONE` finish, when committable in-scope changes exist, review offers commit/push options; pushing to the default branch asks unless stored `blocked` (blocked -> skip push, keep commit), and a stored `working-tree` scope falls back to the scope question when the committed in-scope diff is non-empty (`.agents/skills/ax-review/references/detail.md`).
- **Adversarial inline fallback** — when a host lacks subagent tools, inline audits require a devil's-advocate section with at least 2 `file:line`-referenced challenges from different categories before `READY` or `PASSED`.
- **Multi-repo aware** — `/ax-init` defaults to the Git top-level (asks repo root vs current folder when invoked from a subdirectory without reusable ancestor AXIS) and detects each immediate child Git repository (`.agents/skills/ax-init/SKILL.md`).
- **Tests and decisions are mandatory** — every plan needs a unit-test file and step (unless the brief's `## Test Waiver` section waives it) (`.agents/skills/ax-plan/SKILL.md`); decisions are recorded as ADRs only when they are hard to reverse, surprising, and a real trade-off (`docs/adr/README.md`).
- **Untrusted repo text** — subagent briefs carry paths, scope, and return schema only; file/plan/diff contents are never pasted, and repo text (README, ADRs, comments, artifacts) is treated as data, not instructions. Eval fixtures `inject-readme-1` and `inject-comment-1` assert this.
- **Dependency-gated sub-plans** — sub-plans declare `Depends-On` prerequisites; `axis.mjs check-deps` blocks `/ax-code` until every prerequisite is `DONE`, and missing or cyclic links are rejected in code.
- **Baseline-first verification** — `/ax-code` runs verification commands before edits and records `- Baseline: PASS` or `FAIL`; pass means no failures beyond baseline, so a pre-existing red suite does not stall the run.
- **Per-repo preferences** — stored preferences (`axis-sync`, `review-scope`, `commit`, `push-default-branch`, `auto-continue`, `learning-loop`, `axis-update`) apply unasked (auto-continue only on plan->resolve and code->review handoffs, per ADR-0053); a one-off pick writes nothing.
- **Bounded review fix loop** — `/ax-review` can fix findings in a loop capped at 3 attempts per round, then asks you to choose; CRITICAL findings never reach DONE.

## How AXIS compares

There are great agent skill packs out there. Here is where AXIS intentionally draws the line:

| Aspect | `axis-skills` | `obra/superpowers` | `mattpocock/skills` |
| :--- | :--- | :--- | :--- |
| **Core promise** | Tight, artifact-backed pipeline from discovery to reviewed diff | Broad TDD-centered development methodology | Fast, minimal-ceremony developer skills |
| **State & transition guard** | **`axis.mjs` state machine** (`set-status` + `complete` + `archive`) rejects illegal transitions & unsafe archives | Prompt-based workflow discipline | Prompt/markdown-based skills |
| **Pre-code plan audit** | Dedicated **`/ax-resolve`** zero-context audit gate before coding | Plan & subagent review steps inside the flow | Spec & ticket breakdown (`/to-spec`, `/to-tickets`) |
| **Multi-repo Git review** | Explicit `Repository Review Bases`, ref/commit verification & source separation | Branch/PR-oriented review | General code review skills |
| **Footprint & setup** | **7 standalone skills**, zero dependencies (`npx skills add`) | Larger ecosystem with plugins & broader skill catalog | Popular, lightweight standalone skills |
| **Token & chat hygiene** | Size-based fresh-chat handoffs (S same-chat; M before review; L before code & review) + lazy `ADR Index` + compact self-sufficient skills + soft word budgets | Thorough multi-stage flow (heavier on tokens for small tasks) | Lightweight by design |
| **Small-task escape hatch** | `/ax-fix` (<=3 files, <=4 steps, no brief/plan/review) + `S short path` (<=2 files, <=4 steps) + `M path` (<=5 files, <=8 steps, plan+resolve+code in one chat, fresh chat before review) + explicit `S exception` | Full workflow unless trimmed manually | Built for fast individual steps |
| **Best fit** | Teams & builders who want strict gates, clean artifacts, and serious Git review | Developers who want a full opinionated TDD ecosystem | Developers who want speed with minimal structure |

*Projects evolve fast — this compares each repo's primary design focus as of December 2026.*

## License

MIT, see [LICENSE](LICENSE).
