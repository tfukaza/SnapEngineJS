---
title: SnapLine ownership specification
hidden: true
---

# Ownership specification

The [current architecture](./current-architecture.md) describes implementation;
this page records the public boundaries used to review it.

| Domain | Contract |
| --- | --- |
| Application data | Node types, connector structure, records, payloads, serialization, and history belong to the application. No engine-owned shadow document. |
| Scope | Every object belongs to its nearest explicit graph. Nodes and Groups share one ID namespace, Connectors another across all nodes, and Lines a third; IDs are unique within each graph namespace. |
| DOM structure | The framework alone creates, destroys, reparents, and reorders its elements. Vanilla applications manage their own elements. |
| Representation | SnapLine owns normal node movement/resize, collision state, measurements, and retained line geometry writes. |
| Collection identity | Use persistent domain keys and stable renderer types. Preserve unaffected record, component, DOM, and runtime identities. |
| Structural callbacks | Root insert/connect/remove handlers synchronously reflect accepted engine operations inside one adapter commit. They do not decide acceptance or return promises. |
| Policy | Connector rules and root connection policy reject before mutation. Final drops revalidate the complete atomic proposal and displacement set. |
| Application changes | Ordinary application collection changes reconcile without structural callback echoes. |
| Geometry checkpoints | Committed representation only; no active previews, runtime refs, app payloads, camera state, or history stacks. |
| Teardown | Root/Engine teardown is silent and releases every resource even on failure. |

## Line identity and atomicity

An inserted incomplete line and its accepted connection use the same line ID,
LineState, keyed component, and DOM. Replacement emits one connection event with
all displaced records, not an extra remove event. A failed pointer drop deletes;
cancellation restores an existing reconnect or removes a newly incomplete line.

If an endpoint disappears while a Line remains declared, request removal after
the complete framework commit. A same-commit remount must survive. A Line already
removed by the application and a graph being torn down need no removal request.

## Restore and failure

Restore validates the snapshot before applying node geometry. Keep the root,
keys, and component types stable and retain unchanged runtime states. Geometry
replay does not echo topology/geometry-commit callbacks. The app owns undo stack
and grouping behavior. Saved line anchors seed SSR only and never establish
connections or override live measurement.

Fail fast for invalid IDs, missing scope, asynchronous render work, absent
required handlers, and missing acknowledgment. Use the existing per-Engine
runtime failure boundary; never attempt to roll back arbitrary application data.

## Deliberate exclusions

No edit/view mode, implicit Engine-wide graph, component runtime refs, mandatory
application topology commands, built-in history stack, or external-layout mode.
Whole nodes positioned by another layout system remain a separate capability.
