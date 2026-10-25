---
title: SnapLine NodeGraph composition decision record
hidden: true
---

# SnapLine NodeGraph composition decision record

Status: deferred design record — implementation has not started; remaining API decisions are unresolved
Recorded: 2026-08-15
Reconciled: 2026-10-23; planning status updated 2026-10-24
Related:
[current architecture](./current-architecture.md) ·
[ownership specification](./ownership-specification.md) ·
[migration notes](./migration-notes.md)

This document records the decisions made while designing the next SnapLine
framework API. It is intentionally separate from the current-architecture
document: everything here is proposed until implementation and verification
land.

Initial SSR presentation is implemented under the separate
[implementation plan](../../snapengine/design/ssr-hydration-plan.md), covering
server-rendered nodes/connectors and optional saved line geometry. That work
does not require implementing this proposal's unresolved NodeGraph APIs.
ControlledGraph now owns graph-level line rendering. The remaining NodeGraph
composition, command, and history APIs in this record remain deferred.

## Accepted design directions

These are the latest accepted design directions. Superseded exploration has
been removed. This document does not describe the shipped `ControlledGraph`
API. The feature freeze was lifted on 2026-10-24; the remaining design questions
below still require resolution. Open work is indexed in the root
[roadmap](../../../TODO.md).

### Reference projects are use-case fixtures

Painterly Sandbox, Interview Prep, and other applications are references for
behaviors that SnapLine should be capable of expressing. Their current stores,
record schemas, callbacks, component boundaries, and imperative APIs are not
compatibility requirements.

SnapLine should choose one coherent API according to SNAPZEN ownership rules.
Reference applications should be migrated to that API when necessary. The
behaviors extracted from them become acceptance cases, including:

- atomic replacement of an occupied connection;
- dynamic connectors inside sortable content;
- graph persistence, load, undo, and redo;
- whole-node or perimeter connector surfaces;
- custom line visuals with hit targets and labels;
- deterministic initial geometry and eventual SSR hydration.

Do not add alternate mutation paths, reconciliation modes, or compatibility
shapes merely to preserve how a reference application currently works.

### One topology gateway with named operations

Framework arrays provide the initial graph. After activation, every topology
change goes through a named `NodeGraph` command. The command invokes the
corresponding named callback, the callback synchronously updates framework
state and returns an explicit decision, and SnapLine reconciles to that
decision.

This applies to gestures, application commands, load, collaboration, undo,
and redo. Applications do not mutate topology behind SnapLine and then ask it
to discover the change.

The public API does not use a generic `GraphChange` union, `applyGraphChange`,
or one multiplexed `decide()` callback. The semantic callback families are:

```ts
interface NodeGraphCallbacks<TNode, TConnector, TLine> {
  onNodeInsert?: NodeInsertCallback<TNode>;
  onNodeRemove?: NodeRemoveCallback<TNode, TConnector, TLine>;

  onConnectorInsert?: ConnectorInsertCallback<TConnector>;
  onConnectorRemove?: ConnectorRemoveCallback<TConnector, TLine>;
  onConnectorReparent?: ConnectorReparentCallback<TConnector>;

  onLineInsert?: LineInsertCallback<TLine>;
  onLineConnect?: LineConnectCallback<TLine>;
  onLineRemove?: LineRemoveCallback<TLine>;

  onGraphRestore?: GraphRestoreCallback<TNode, TConnector, TLine>;
  flushMutation?: (mutation: () => void) => void;
}
```

The exact generic spelling is not final. The accepted behavior is:

- a node removal includes its connectors and incident lines in one atomic
  decision;
- a connector removal includes its incident lines in one atomic decision;
- connector reorder within the same logical node is geometry/layout work, not
  topology;
- connector reparenting is topology;
- a line connection includes every line displaced by capacity policy, so an
  occupied-target replacement is one callback, one framework update, and one
  history operation;
- adapters provide the synchronous framework flush boundary;
- an opt-in `defaultCallbacks(...)` quickstart is composed from exported pure
  reducers.

### There is no public preview-line concept

A line being drawn is not a different entity or a separate presentation
record. Every rendered line uses the same runtime entry and the same framework
component:

```ts
interface GraphLineEntry<TData = unknown> {
  id: LineId;
  sourceConnectorId: ConnectorId;

  // Null only while a newly created line is following the pointer.
  targetConnectorId: ConnectorId | null;

  data: TData;
  mirror: LineMirror | null;

  // Null means that SSR must omit the line until geometry is available.
  initialGeometry: LineGeometrySnapshot | null;
}
```

The runtime collection does not expose `isPreview`, `draft`, a preview union,
`LinePresentationInsert`, `LinePresentationRemove`, `renderableLines`, or a
separate preview collection. SnapLine may still keep private gesture state
such as `creating`, `reconnecting`, or `over-target`; private engine state does
not become framework topology.

New-line gesture lifecycle:

```text
pointer threshold
    -> create one line with targetConnectorId: null
    -> onLineInsert asks the framework to render that line
    -> pointer movement writes geometry through the retained LineMirror
    -> successful release calls onLineConnect
    -> unsuccessful release calls onLineRemove
```

An accepted connection retains the same line ID, mirror, keyed component, and
DOM element. SnapLine never replaces an incomplete line with a second
"canonical" line.

Reconnect lifecycle:

- the canonical endpoints remain unchanged while the mirror follows the
  pointer;
- successful release calls `onLineConnect` with previous endpoints, next
  endpoints, and any displaced lines;
- releasing unconnected calls `onLineRemove` when the interaction semantics
  mean disconnect/delete;
- canceling restores the mirror to the unchanged endpoints without a topology
  callback.

The working event shape is:

```ts
interface LineConnectEvent<TLine> {
  line: TLine;
  previousEndpoints: LineEndpoints | null;
  nextEndpoints: LineEndpoints;
  displacedLines: readonly TLine[];
}
```

`onLineConnect` always means "commit this line at these endpoints." A null
`previousEndpoints` denotes its first completed connection. Reconnect,
direction change, and occupied-target replacement are context carried by the
same semantic operation rather than separate public line kinds.

### Structural rendering, history, and persistence

`onLineInsert` is structural framework work: the line must exist in the
framework collection so the application can render its chosen component.
It is not committed topology while `targetConnectorId` is null.

Therefore:

- inserting an incomplete line does not create a history entry;
- removing that incomplete line does not create a history entry;
- the first successful `onLineConnect` creates the topology/history entry;
- reconnect and displaced-line replacement are each one atomic history entry;
- `captureSnapshot()` excludes incomplete lines and all runtime mirrors;
- `restore(snapshot)` is the named atomic path for load, undo, and redo.

Runtime node and line dictionaries may contain mirror fields for direct
imperative access. They are deliberately not serializable documents. The
official graph snapshot boundary produces plain topology and committed
geometry; reference applications must persist that representation rather
than cloning runtime entries.

### Composition and graph scope

`NodeGraph` is a real container with ordinary framework children. Headers,
footers, overlays, lines, nodes, fragments, conditions, and keyed loops may all
be declared directly inside it. `Node` does not secretly render outgoing
lines, and `NodeGraph` does not require snippets or render functions for graph
composition.

Each `NodeGraph` creates a distinct runtime graph scope under its Engine.
Connector IDs, candidate discovery, line reconciliation, selection, queries,
and imperative commands are graph-scoped rather than merely engine-scoped.
Two graphs under one Engine cannot connect to or replace one another's
objects.

Svelte exposes direct bindable mirrors and React uses refs. Runtime node arrays
may therefore use entries such as:

```ts
interface GraphNodeEntry<TData = unknown> {
  id: NodeId;
  data: TData;
  initialGeometry: InitialNodeGeometry;
  mirror: NodeMirror | null;
}
```

### Representation and SnapSort integration

SnapLine/SnapEngine own live geometry. Pointer movement, CSS transforms, path
writes, hover, and other representation changes do not update framework graph
arrays. Geometry commit notifications may update persisted mount seeds without
becoming topology changes.

Nodes need two explicit geometry ownership modes:

```ts
type NodeGeometryOwnership =
  | { kind: "snapline"; initial: InitialNodeGeometry }
  | { kind: "layout" };
```

- `snapline` means SnapLine writes node transforms and resize geometry;
- `layout` means an ancestor or layout system owns position and size while
  SnapLine measures them;
- SnapSort and SnapLine never bind to or write the same DOM element;
- a sortable item that is also a graph node uses nested elements with explicit
  ownership.

A node-level geometry invalidation primitive lets integrations report that
descendant connector positions changed without a node resize:

```ts
node.invalidateGeometry();
connector.invalidateGeometry();
```

The final name is open. The behavior must coalesce DOM measurement, connector
collider updates, and incident-line writes at scheduler-safe stages. SnapLine
does not acquire a SnapSort dependency or discover sortable ancestors.

SnapSort ghosts render connector-looking presentation markup only. They never
mount a second live `Connector` with the same graph-scoped ID.

### Connector surfaces and custom line rendering

Connector IDs are opaque, stable, application-supplied identities. Callbacks
carry endpoint mirrors and application metadata; applications do not parse an
ID string to recover its node or port.

A connector surface must be able to define broad-phase bounds, source hit
testing, target hit testing, and anchor resolution. This supports point ports,
rectangular or circular node perimeters, and other explicit interaction
surfaces without creating special node-edge APIs.

A custom line component receives the uniform line entry. Its live mirror owns
one geometry writer, and that writer may update multiple retained targets such
as a visible SVG path, a wider hit path, and an HTML label. Pure geometry does
not require framework renders.

### Initial geometry and SSR alignment

Managed nodes receive one-shot initial `x`, `y`, and optional size values.
Lines receive complete start/end anchor geometry, not `initialX`/`initialY`.
Changing an initial seed after mount does not control live geometry; history,
load, and collaboration use an explicit batched geometry-restore command.

Align future NodeGraph rendering with the separate SSR plan:

- a line with saved geometry and `mirror: null` renders static markup;
- hydration attaches its mirror to the same keyed component and DOM;
- a line without initial geometry is omitted instead of painted at `(0, 0)`;
- saved connector and line geometry are representation snapshots, never
  topology or collision authority;
- implementation depends on the Core and adapter lifecycle in the SSR plan.

## Unresolved design questions

Resolve these before turning the deferred proposal into an implementation plan:

1. Final callback/controller type signatures and naming for the named topology
   operations. The accepted direction rejects a generic `GraphChange` union or
   multiplexed decision callback.
2. Whether connector structure receives a standard record shape or stays
   application-defined inside node records/components.
3. Subscription naming, line-render entry representation, and callback tense.
4. History projection and serialization when application records contain runtime
   refs; geometry replay, grouping, and multi-node transaction semantics.
5. Broader representation snapshot capture and revision validation for history
   and restore. Initial saved-line presentation follows the separate SSR plan;
   the NodeGraph-wide snapshot API still needs its own design.

Do not revive older generic transaction-union or callback proposals to fill
these gaps. The existing ownership specification and current architecture
remain authoritative for shipped behavior.
