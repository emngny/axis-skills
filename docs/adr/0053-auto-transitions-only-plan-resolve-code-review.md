# 0053: Auto transitions only plan->resolve and code->review
Status: Accepted
Context: ADR-0033 scoped auto-continue to same-chat-Recommended handoffs, letting resolve M->code, grill->plan/code, init return, and host-supported branches pass unasked.
Starting code execution stayed implicit on the M path while other gates asked, which read as inconsistent.
Decision: `auto-continue=on` suppresses the handoff ask only at plan->resolve and code->review (any Size).
Resolve->code never auto-continues and always asks; grill/init handoffs always ask; the host-supported and M unconditional branches are removed. Remember options appear only when stored auto-continue != on, and never at the resolve->code ask. This supersedes ADR-0033's same-chat-Recommended scope; ADR-0028 storage mechanics unchanged.
Consequences:
- The explicit gate sits before code execution, the highest-commitment step; review entry is automatic when the preference is on.
- One rule for both auto transitions: preference on plus those two edges, nothing else.
