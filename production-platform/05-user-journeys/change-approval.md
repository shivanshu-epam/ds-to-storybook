# Change approval (cross-journey reference)

Applies to journeys 3, 4, 5 and 6.

## Who approves what

| Change | Source | Approver(s) | Then |
| --- | --- | --- | --- |
| Figma set changed (styles, content, docs) | Figma | Designer of that file | PR reviewer merges |
| Figma API change (property added/renamed/removed, variant removed) | Figma | Designer **and** DS owner (breaking: triage) | PR reviewer merges |
| Token collection change | Figma | DS owner (impact shown) | PR |
| AI proposal (names, usage, code map) | AI | DS owner / role per kind | Regeneration |
| Code → Figma patch | Code | Designer | Plugin applies |
| Conflict resolution | Both | DS owner (+ designer for visuals) | Merge decision |
| Identity (merge/split/rename components) | Person/AI | DS owner | Registry commit |

## Rules

1. Approvals bind to **content hashes**. Different content → approval void.
2. "Approve all" creates one approval per item (auditable individually).
3. Rejections need no reason but accept one; reasons become visible to developers.
4. Nothing is applied with a pending item in the **same set**; other sets can proceed.
5. Every approval is an audit event: who, role, when, item, hash, surface (plugin/app).

## States

See [synchronization-engine.md — Diagram 8](../04-architecture/synchronization-engine.md).

## Error scenarios

| Scenario | Handling |
| --- | --- |
| Designer approves, then edits again before sending | Item becomes `superseded`; plugin asks for a new decision |
| Two designers approve different versions | Last export wins; earlier approval superseded; both in audit |
| App unreachable from plugin | Offline export `@2` with decisions; uploaded later; hashes still checked |
| Approver loses role | Pending approvals by them stay valid (time-of-approval rule); visible in audit |
