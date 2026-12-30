# 0048: New behavior lands with its pin
Status: Accepted
Context: Review of behavioral-eval core found three LOWs with one root:
new summary label, negative-usage fallback, duplicated defaults literal.
Decision: A new field, label, or fallback path is not done until a test
pinning it lands in the same change; unpinned behavior regresses silently.
Consequences:
- Reviewers ask "where is the pin" for every new branch outcome.
- Pins stay minimal: existence + exact value for scalars, not prose copies.
