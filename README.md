# axis-skills

<p align="center"><img src="assets/axis-logo.png" alt="AXIS logo" width="180"></p>

![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg) ![Skills](https://img.shields.io/badge/skills-6-brightgreen.svg)

AXIS is a workflow of six agent skills that take a task from discovery to reviewed code. Each step writes a file the next step reads, so every phase starts from a clean, explicit artifact instead of a long chat history.

## Workflow

```mermaid
flowchart LR
  A["ax-init<br/>one-time setup"] --> B["ax-grill<br/>discovery"]
  B --> C["ax-plan<br/>zero-context plan"]
  C --> D["ax-resolve<br/>audit + READY"]
  D --> E{{"new chat (recommended)"}}
  D -.->|same chat| F
  E --> F["ax-code<br/>implement + tests"]
  F --> G{{"new chat (recommended)"}}
  F -.->|same chat| H
  G --> H["ax-review<br/>diff audit"]
```

ax-grill -> ax-plan -> ax-resolve -> ax-code -> ax-review

## Install

```sh
npx skills add emngny/axis-skills
```

Full guide: [https://emngny.github.io/axis-skills/axis-howto.en.html](https://emngny.github.io/axis-skills/axis-howto.en.html)

## Update

```sh
npx skills update --source emngny/axis-skills -p
npx skills update --source emngny/axis-skills -g
```

`--source emngny/axis-skills` limits the update to AXIS skills. `-p` updates project-scoped skills; `-g` updates global skills. Updates only work for skills installed with `npx skills add emngny/axis-skills`; manually copied files are not tracked and will not update.

## Supported environments

- Hosts with subagent tools run the full delegation path in `/ax-resolve` and `/ax-review`.
- Hosts without a subagent tool still complete the flow: inspection runs inline, and the inspection record remains mandatory.
- Hosts without a native question tool fall back to plain-text questions.
- Node.js is required for `axis.mjs` status handling and for the test suite; git is required for review bases and diff collection.

## Skills

| Skill | What it does |
| :--- | :--- |
| `ax-init` | Initialize AXIS in a repository or multi-repo workspace. |
| `ax-grill` | Clarify task requirements and produce a brief. |
| `ax-plan` | Turn an approved brief into a self-contained execution plan. |
| `ax-resolve` | Audit a draft plan, resolve gaps, and mark it READY. |
| `ax-code` | Implement a READY AXIS plan with its required tests and verification. |
| `ax-review` | Review repository changes against their execution plan. |

## What we did well

- **Implementation waits for READY** — `/ax-code` starts only from a `Status: READY` plan; explicitly selected `IN_PROGRESS` work can resume with READY provenance (`.agents/skills/ax-code/SKILL.md`).
- **Fresh chat recommended between phases** — `/ax-resolve` and `/ax-code` offer a new chat (recommended) so the next agent reads only the written files. You can also continue in the same chat; the skill then loads the next skill there (`.agents/skills/ax-resolve/SKILL.md`, `.agents/skills/ax-code/SKILL.md`).
- **Multi-repo aware** — `/ax-init` detects the root repo and each immediate child Git repository (`.agents/skills/ax-init/SKILL.md`).
- **Tests and decisions are mandatory** — every plan needs a unit-test file and step (unless the brief explicitly waives it) (`.agents/skills/ax-plan/SKILL.md`); decisions are recorded as ADRs only when they are hard to reverse, surprising, and a real trade-off (`docs/adr/README.md`).

## Known limitations

- The reviewing subagent often runs the same model as the authoring agent, so the fresh-eyes effect is limited.
- Tests assert skill text and repository hygiene; they do not prove end-to-end skill behavior on sample repositories.
- `axis.mjs` covers status transitions only; plan and brief content quality still depends on the executing agent.
- Legacy artifacts (`01-brief.md`, `02-plan.md`, basename-recovered links) are unsupported since ADR 0015.
- The S short path applies only to work meeting its tiny criteria; anything larger takes the full flow.

## License

MIT, see [LICENSE](LICENSE).
