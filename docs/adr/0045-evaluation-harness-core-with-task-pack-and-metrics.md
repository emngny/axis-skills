# 0045: Evaluation harness core with task pack and metrics
Status: Accepted
Context: The skill set claims token efficiency and quality across trivial-to-hard work, but nothing measures success, rework, token use, or stuck outcomes on representative tasks; manual spot checks cannot compare changes reliably.
The alternative is adding only documentation or scoring archived artifacts, which gives no repeatable pass/fail signal and no isolated run per task.
Decision: Add `evals/tasks/*.json` with 8 fixtures (2 ax-fix trivial, 2 S, 2 M, 2 L) carrying prompt, minimal fixture files, and verification command, plus `scripts/eval.mjs` with `--validate`, `--task <id>`, `--out <file>`, `--keep`, `--timeout <sec>`.
The runner isolates each task in a temp copy with git init, invokes `AXIS_EVAL_CMD` in that cwd with `AXIS_EVAL_PROMPT`, `AXIS_EVAL_PROMPT_FILE`, and `AXIS_EVAL_TASK_ID` env vars, and reports JSON plus table metrics: task/tier, exit, success, rework (fix attempts + review rounds), estimated tokens (prompt + work artifacts + changed files, words * 1.3), stuck (nonzero/timeout/unfinished status), duration; `--validate` checks task JSON without an agent command and default timeout is 300s.
Consequences:
- Eval runner needs a user-supplied agent command; `--validate` and unit tests work offline, while real runs depend on the configured command's behavior.
- New tracked paths (`evals/`, `scripts/eval.mjs`, task pack, eval tests, docs) need `.gitignore` allowlist entries and CI test coverage; `node --test tests/*.test.mjs` includes the runner's unit tests.
- Metrics are file/process heuristics (word-based token estimate, artifact round counts), not provider billing telemetry.
- README/EN-TR guides, AGENTS facts, and the ADR index document how to validate and run the harness.
