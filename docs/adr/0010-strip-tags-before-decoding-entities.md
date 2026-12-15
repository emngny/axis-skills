# 0010: Strip tags before decoding entities
Status: Accepted

Context: Privacy scan decoded entities before stripping tags, so encoded brackets became markup and the term inside was stripped instead of scanned.
Literal angle brackets in prose were also over-stripped by the old any-tag pattern, and regenerating every digest would make the new order sticky.

Decision: Strip only real tags first, then loop-decode entities until stable, then NFC-normalize, lowercase, and drop U+0307.
Encoded tags are therefore literal text; a term split by an encoded tag is no longer joined.

Consequences:
- Encoded-bracket text and literal bracketed prose stay scannable (fail-closed).
- Terms split by encoded tags are not detected; real markup still is stripped.
- Reversing the order requires regenerating every forbidden digest.
