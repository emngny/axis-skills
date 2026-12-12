# 0005: Guard guide tabs and test the guard
Status: Accepted

Context:
Guide tab handler threw on missing panel id.
No test checked target/id parity.

Decision:
Handler looks up panel first and returns without touching classes when missing.
Parity test enforces exact set equality.

Consequences:
- Typo degrades to no-op click instead of throw.
- Defense-in-depth (guard + test) accepted as small duplication.
