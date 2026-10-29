---
title: NodeGraph migration
hidden: true
---

# NodeGraph migration

Replace the former graph bridge with an explicit NodeGraph root and keyed
application-rendered Lines. The root takes callbacks and ordinary children, not
a document or renderer component. Require stable IDs and explicit one-shot
initialGeometry on Nodes/Groups. Keep component IDs separate from React keys.

Replace generic line-list decisions with void onLineInsert/onLineConnect/
onLineRemove render handlers; reject through policy before mutation. Configure
createLineId for new gestures and create application payloads during insertion.
Optional immutable connection/removal helpers preserve application-specific
fields and unaffected records.

Replace canonical-list pushes with direct application collection edits. Use
graph.commit for coordinated changes and in-place geometry restoration. Missing
endpoints after a complete commit request removal rather than preserving latent
connections. Whole graph teardown remains silent.

Access objects through graph.query or engine.query; do not store runtime refs
in application records. Geometry capture contains representation only; persist
your own application records separately and own your history stacks. Preserve
keys and renderer types during replay to retain runtime and DOM identities.
