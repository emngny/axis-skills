# 0012: Scan whitespace and zero-width copies

Status: Accepted

Context: Indented wraps, tabs, and zero-width splits can evade the privacy scan.
ADR 0009 and ADR 0010 define scan coverage and HTML decoding order, but not whitespace or zero-width normalization.

Decision: Scan whitespace-collapsed and whitespace-removed copies in addition to the existing newline-removed copy.
Strip U+200B–U+200D, U+2060, and U+FEFF before scanning copies.

Consequences:
- Stored digests remain unchanged.
- Cross-word false positives are accepted so possible matches fail loud.
