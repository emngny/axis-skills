# 0013: Scan decoded-unstripped copy

Status: Accepted

Context: The tag strip removes any `<letter...>` span, so bracketed prose and wrapped identifiers vanish before hashing.
ADR 0010 keeps real markup stripped, but the pattern cannot tell HTML from prose such as `<work_dir>`.

Decision: Keep the tag-stripped decoded base, and add a decoded-unstripped base (entity-decode without tag-strip).
Scan both bases with all three whitespace variants from ADR 0012.

Consequences:
- Stored digests remain unchanged.
- Terms split by encoded tags remain undetected, per ADR 0010.
- Scan cost roughly doubles; bracketed identifiers fail loud.
