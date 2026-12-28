# 0037: Broaden privacy normalization
Status: Accepted
Context: The privacy scan missed terms split by soft hyphen, LRM/RLM and other format characters,
variation selectors, or fullwidth letters, because normalization stripped only five zero-width characters and used NFC.
Decision: Strip `/[\u00AD\u034F\u200B-\u200F\u2060-\u2064\uFE0F\uFEFF]/g` plus `.normalize('NFKC')` in `normalize`.
This supersedes the normalization parts of ADR 0010 and ADR 0012; ADR 0013 is unchanged.
Consequences:
- Planted terms split by the broadened strip set or fullwidth width variants are detected.
- Stored digests remain unchanged.
- Copies are NFKC-normalized before scanning; other scan copies and tag/entity handling stay as before.
