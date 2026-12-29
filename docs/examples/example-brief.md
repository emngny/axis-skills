<!-- EXAMPLE ONLY: illustrative artifact, not a live brief/plan. -->
# Brief: Example: add retry to HTTP client
**Status:** LOCKED
**Size:** M
**Host subagents:** supported
## Goal
Add bounded retry to the HTTP client so transient failures recover without user action.
## Scope
- **In:** Retry with backoff in the client request path; unit tests for retry counts.
- **Out:** Changing public client API; retrying non-idempotent POST requests by default.
## Codebase Findings
- `src/http/client.ts`: single request path, no retry logic today.
## Decisions & Edge Cases
| Condition | Decision | Exception |
| :--- | :--- | :--- |
| Transient 5xx response | Retry up to 3 times with backoff | POST requests are not retried by default |
## Acceptance Criteria
- [ ] GET request retries transient failures up to 3 times.
- [ ] Exhausted retries surface the last error unchanged.
## Test Waiver
- None
## ADR Needed
- None
