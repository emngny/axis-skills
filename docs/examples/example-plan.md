<!-- EXAMPLE ONLY: illustrative artifact, not a live brief/plan. -->
# Plan: Example: add retry to HTTP client
**Status:** DRAFT
**Brief:** example-brief.md
**Context:** Transient failures currently fail the request immediately. Out of scope: API changes, non-idempotent retries.

## Repository Review Bases
| Repository | Planned changes | Review base |
| :--- | :--- | :--- |
| `.` | `src/http/client.ts`, `src/http/client.test.ts` | Branch: refs/heads/main |

## Contracts & Error Behavior
- **Interfaces/Schemas:** Retry options `{ maxAttempts: 3, baseDelayMs: 100 }` on the existing client config.
- **Errors & Edge Cases:** Attempts exhausted -> last error propagates unchanged.

## Reuse & Patterns
- Existing backoff helper in `src/http/backoff.ts`: reuse, do not reinvent.

## File Map
| Action | Path | Responsibility |
| :--- | :--- | :--- |
| MODIFY | `src/http/client.ts` | Wrap request path with bounded retry |
| MODIFY | `src/http/client.test.ts` | Retry count and exhaustion cases (illustrative) |

## Atomic Steps (Strict Order)
1. **Write Unit Tests** (`src/http/client.test.ts`)
   - **Setup/Mocks:** Fake transport returning scripted status sequences.
   - **Cases:** Success after 2 transient failures; exhaustion propagates last error.
2. **Add bounded retry** (`src/http/client.ts`)
   - **Target:** request method.
   - **Change:** (a) Loop attempts up to maxAttempts with backoff. (b) Skip retry for POST by default.

## Verification
- Baseline: <PASS passed/total | FAIL test names>
- **Commands:** `node --test tests/validate-skills.test.mjs` (illustrative placeholder)
- **Done When:**
  - [ ] GET retries transient failures up to 3 times.
  - [ ] Exhausted retries surface the last error unchanged.
