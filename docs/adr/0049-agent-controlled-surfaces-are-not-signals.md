# 0049: Agent-controlled surfaces are not signals
Status: Accepted
Context: Eval review found two MEDIUMs with one root: agent could forge
eval-usage.json, and degrade verify probed a directory the agent controls.
Decision: Verification inputs come from harness-produced signals only (env, mtime, pre-spawn snapshot); agent-writable files are data, never proof.
Wrapper-overwrite-after-exit is the documented usage contract for host token files.
Consequences:
- Residual forgery by a contract-aware agent is accepted and documented,
  not silently trusted.
- Fixture asserts key off harness env, never agent-deletable paths.
