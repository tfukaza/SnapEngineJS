---
title: SnapLine NodeGraph composition contract
hidden: true
---

# NodeGraph composition

Status: implemented and verified on 2026-10-27 against the approved NodeGraph contract.
The root [roadmap](../../../TODO.md) tracks open work.

## Purpose

Make a graph an explicit composable scope while retaining application data and
framework DOM ownership. Independent roots share an Engine without sharing
connections, selection, or graph-specific tools.

## High-level flow

```text
new line gesture:
    application supplies stable ID
    engine creates one line state
    render callback adds incomplete application record
    keyed Line component binds the same state

pointer movement:
    engine updates internal geometry
    scheduled property writes paint retained elements

accepted connection:
    policy validates complete connection and displacements
    engine updates internal state
    one callback updates application endpoints and displaced records

application changes:
    application updates keyed collections
    framework reconciles component structure
    engine resolves the resulting declarations

load or undo:
    application restores its document
    engine restores committed geometry in the same coordinated commit
    unchanged keyed objects remain mounted
```

SnapLine separates application records from live interaction state. The
application owns data and structural DOM. The engine owns input, connections,
geometry, collision state, and retained property writes.

## Graph ownership and discovery

Every object belongs to an explicit NodeGraph/GraphController root. Each root
owns its registry: domain indexes, line declarations, selection, groups,
interaction bookkeeping, and reconciliation. There is no engine-wide default
graph. Domain IDs are required and construction-only. Nodes and Groups share
one namespace, Connectors share another across all nodes, and Lines have a
third. IDs are opaque and unique within each namespace in a graph.

Core runtime IDs remain separate from persistent domain IDs. Engine.query
provides typed engine-wide discovery; graph.query filters that inventory to
its scope, preserving activation, subclass, readonly snapshot, and subscription
contracts. `useNodeGraph()` accesses the enclosing framework root; component
refs and runtime states in application records are not part of this boundary.

Frameworks own component lifetimes. Unmount removes runtime membership before
cleanup; remount creates a new runtime identity. Vanilla code constructs,
hydrates, dehydrates, and destroys primitives explicitly. Whole graph teardown
is silent and does not ask the application to rewrite its document.

## Component declarations and structural commits

NodeGraph receives ordinary framework children, not a canonical document or a
renderer factory. Nodes/Connectors register on mount. Each mounted Line declares
`id`, `fromConnectorId`, nullable `toConnectorId`, and optional opaque `payload`.
Bindings update declarative inputs without recreating their runtime state.

Render node, line, and connector collections with persistent domain keys. Keep
renderer component types stable. Keys preserve sibling component/DOM identity;
they do not guarantee zero React render calls. Immutable helpers retain
unchanged record references and return the original collection on a no-op.
Framework rerenders do not replace engine-owned transforms or SVG geometry.

An application action edits its collections directly. Components reconcile
these changes without echoing structural callbacks. `graph.commit` coordinates
multi-record changes and geometry restoration synchronously through the
framework adapter. The adapter invokes its mutation once, flushes structure and
bindings, propagates errors, and never retries or retains work.

## Named line lifecycle

A new pointer gesture checks required render handlers and obtains an ID through
application `createLineId`. It creates one LineState and invokes `onLineInsert`
inside the adapter commit. The application adds a record with a null target;
the mounted Line claims the existing state. There is no public preview record,
separate preview renderer, or runtime state field in application records.

Connector rules and graph `canConnect` validate candidates before mutation,
including complete displaced-line information. On an accepted drop, the engine
updates internal bookkeeping and invokes `onLineConnect` once. The handler
updates endpoints and removes displaced records atomically. No additional
removal notification is emitted for replacement displacements.

Render handlers return void and must update declarations synchronously. A
promise or missing acknowledgment is a contract failure, not rejection. The
application creates payloads in `onLineInsert`; no separate seed resolver is
needed. Existing connector input/connection observations remain distinct from
root structural render handlers.

A failed pointer drop removes a new incomplete line or the existing reconnecting
line through `onLineRemove`. Cancellation restores a reconnect's committed
connection without a topology callback, or removes a new incomplete line.

After a complete framework commit, a remaining line whose non-null endpoint
is missing receives one removal request. Same-commit endpoint remounts survive.
A Line already unmounted by the application needs no request. Missing endpoints
do not remain indefinitely latent.

## Geometry and scheduling

Ordinary nodes are engine-positioned and engine-resized. `initialGeometry`
provides one-shot world position and optional unscaled dimensions; it does not
control the live node after activation. There are no edit/view or geometry
ownership modes. Whole nodes positioned by external layout are deferred.

The framework creates/removes/reorders elements. SnapLine writes transforms,
dimensions, SVG attributes, and other permitted retained properties through
SnapEngine stages. Pointer movement does not update framework collections.
Geometry writers have one owner and may paint several retained targets.
Observers use subscribeGeometryUpdateRequests, select their scheduler stage,
and read copied geometry snapshots there.

Node/connector scheduleGeometryUpdate requests coalesced measurement and
incident-line refresh. Applications use this for dynamic content. Neither
asset discovers the other's ancestors or acquires a dependency on it. Existing
SnapSort visual invalidation can be composed by the application, but notification
alone does not promise zero-frame dependency latency.

## Persistence and restoration

The application serializes its records and owns history grouping/stacks.
Graph.captureGeometry captures copied committed node positions/authored sizes
and valid saved line anchors. It excludes incomplete lines, runtime references,
application payloads, camera state, and selection. Active drags, resizes, and
reconnects do not overwrite committed checkpoints with prospective geometry.

Restore application collections and graph geometry within one commit. Stable
keys and IDs retain surviving runtime objects/DOM. Validate snapshot values
before applying geometry and resolve restored node IDs after target components
finish mounting. Invalidate active gesture work before replay. Recompute
connector geometry and group membership through engine scheduling; do not echo
connection or geometry-commit notifications for replay.

Saved anchors are SSR presentation seeds matched to exact line/endpoint IDs,
not topology or collision authority. Without usable saved geometry, omit line
SVG until client geometry is ready. Hydration retains seeded markup. SVG marker
IDs must remain unique when different scopes reuse domain IDs.

## Tools, policy, and failure

Selection, groups, minimaps, and camera-fit discovery use graph scope. Nodes
have one direct group parent; cycles are rejected; group carry deduplicates
members without changing selection. Existing group policies remain explicit.
GraphCamera composes the chosen SnapZap camera; it does not introduce a second
input controller or animation clock. Graph roots share their Engine's world and
camera rather than creating independent viewports.

Custom connector roots use native HTML/SVG source targeting, collider broad
phase, target hit testing, and anchor resolution. Filter out foreign graph
candidates before admission. Snapshot coordinate spaces remain explicit.

Contract failures use the existing per-Engine runtime boundary. Cleanup releases
input claims, writers, subscriptions, tasks, and runtime bindings even when
callbacks fail. No arbitrary application-state rollback is attempted. Another
graph under the same Engine is not a separate failure boundary.

## Deliberately deferred

Whole nodes positioned by CSS, SnapSort, or other external layout remain a
separate capability. Do not add ownership modes or direct asset coupling for
this rare case. Preserve callback and geometry scheduling primitives for a
future focused integration. SnapLine owns neither history stacks nor application
node factories. Direction-neutral connector semantics and line-drop insertion
remain separate roadmap decisions.
