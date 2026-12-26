# 0033: auto-continue applies only to same-chat-Recommended handoffs
Status: Accepted
Context: ADR-0028 scoped the stored auto-continue preference to all handoffs, so one "Continue and remember" answer silently cancelled the fresh-chat gate on every later L plan (ax-resolve -> ax-code and ax-code -> ax-review loaded unasked in the same chat).
Decision: `auto-continue=on` loads the next skill unasked only where the handoff's Recommended option is same-chat continuation (ax-init return, ax-grill -> ax-plan/ax-code, ax-plan -> ax-resolve, ax-resolve M -> ax-code, ax-code S -> ax-review (plans always fresh-chat)). Where fresh-chat is Recommended for a plan (ax-resolve L -> ax-code; ax-code any plan -> ax-review), the gate asks as usual with a one-line `auto-continue ignored for fresh-chat handoff` notice; missing/unrecognized plan Size counts as L. This narrows ADR-0028's "Handoffs auto-continue only when the auto-continue preference says so" sentence.
Consequences:
- Stored `auto-continue=on` still removes confirmation fatigue on small/same-chat flows, but large-work fresh-chat hygiene survives a one-time remember answer.
- M plans keep same-chat auto-continue at ax-resolve -> ax-code only; ax-code -> ax-review is fresh-chat for every plan, S briefs same-chat.
- ADR-0028's preference storage mechanics are unchanged; only the handoff scope narrowed.
