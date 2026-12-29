# 0046: Dual-mode evaluation with AXIS artifact evidence
Status: Accepted
Context: A real run of the 8 simple eval tasks passed 8/8 with rework 0 because S/M/L prompts never required AXIS and skills were copied into the workdir, so the harness measured general agent capability and inflated token counts instead of AXIS workflow quality.
The alternative is keeping free-form prompts and reporting artifact counts only, which cannot show whether AXIS improves outcomes or what it costs.
Decision: Add `--mode axis|free` (default axis) plus `axisPrompt` fields; axis mode copies `.agents/skills`, seeds a minimal `.axis` skeleton, and requires `success = verify && axisUsed` for S/M/L where `axisUsed` means a dated brief/plan exists under `.axis/work` (trivial `axisUsed=null`); free mode gets no copied skills or seed and `success = verify`, with `axisUsed` still reported.
Token estimates exclude `.git/`, `.axis/`, and `.agents/`; all 8 tasks are hardened honestly to multi-file/ambiguous fixtures with strict shared verification (edge cases, error paths, public API, regressions) used identically by both modes; no mode is sabotaged.
Consequences:
- `axis` and `free` runs produce comparable JSON rows (mode, axisUsed) and are compared via two `--out` runs; axis mode costs extra spawn time and tokens because it exercises the workflow.
- Task JSON schema gains required `axisPrompt`; task fixtures and `verify.mjs` expand beyond single-file fixes; runner/test/docs/guides need matching updates.
- `axisUsed` is file-evidence based (artifact presence), not transcript proof; trivial `/ax-fix` usage remains unobservable and is not part of success.
- Results show AXIS benefit only if the stricter shared checks and workflow genuinely help; free mode can still succeed when the agent solves tasks directly.
