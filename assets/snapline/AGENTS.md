# SnapLine

Framework-neutral graph interaction with Svelte and React bindings in one raw-
source package. Read the root AGENTS.md and SNAPZEN.md before API changes.

## Ownership

- Every object/tool belongs to an explicit NodeGraph / GraphController. No
  implicit Engine-wide graph exists. Domain IDs are required and scoped.
- Applications own records and structural DOM; Engine owns representation.
  Framework adapters never insert/remove/reparent DOM structurally.
- Component-owned state activates under its runtime parent and detaches DOM
  before destroy(false). Vanilla callers manage activation explicitly.
- Ordinary Node transforms and resize dimensions are engine-owned. Initial
  geometry is one-shot. Fixed inline dimensions belong in initialGeometry,
  not presentation props; omitted axes can use content/stylesheet classes.
  Restore releases engine inline sizes to those rules. Do not add edit/view
  or external-layout modes.
- Whole nodes inside external layouts are deferred. Preserve low-level callback
  and scheduling seams without adding a SnapSort dependency.

## Graph declarations and callbacks

NodeGraph accepts ordinary children. Nodes and Connectors register on mount;
Line primitives declare connection records and bind retained geometry writers.
Use stable domain keys for node/connector/line loops, never indices or values
created during render. Preserve untouched record references and component types.
No per-frame pointer movement should rewrite framework collections.

Graph callbacks are createLineId, canConnect, onLineInsert, onLineConnect,
onLineRemove, onGeometryCommit, and onDiagnosticsChanged. Policy is synchronous
and side-effect free. Render callbacks return void, update declarations inside
a synchronous adapter commit, and must acknowledge the operation. A promise,
missing callback, or mismatched declaration is a contract error.

New incomplete and accepted lines share one runtime state and framework key.
Atomic replacement carries displacements in onLineConnect, with no second remove
callback. Failed pointer drops delete; cancellation restores an existing line or
removes an incomplete one. Missing endpoints after a complete commit request
removal. Same-commit remounts survive; whole graph teardown is silent.

Application changes directly update collections without callback echoes. History
and serialization belong to the application. Geometry checkpoints capture
committed state, excluding incomplete lines and runtime refs. Restore geometry
and collections in a coordinated commit, preserving unchanged keyed identities.

## Runtime discovery and tools

engine.query is Engine-wide typed discovery; graph.query is its scoped view.
Generated runtime IDs and persistent domain IDs are distinct. useNodeGraph()
accesses the root context. There are no component state input/output refs or
runtime objects embedded in application records.

Selection, group membership, diagnostics, minimaps, and camera-fit discovery are
graph-scoped. A node has one direct group parent; cycles are rejected; carrying
a group deduplicates descendants without adding them to selection.
GraphCamera composes SnapZap camera controls without another RAF/input loop.
Graphs share Engine world coordinates/camera and per-Engine failure isolation.

## Geometry and input

Use SnapEngine READ/WRITE stages. bindGeometryWriter owns one retained painter,
primes it, and returns a disposer safe against replacement. A writer may paint
multiple retained targets. Multicast observers use subscribe names; geometry
update observers notify before scheduled work and do not prime. Consumers choose
their own stage and read snapshots there.

Node/Connector.scheduleGeometryUpdate coalesces measurement and incident-line
work. Preserve coordinate-space distinctions: authored world position, unscaled
local dimensions, world collision bounds, and minimap CSS pixels.
Custom connector roots use native HTML/SVG targeting and pointer capture, with
collider broad phase and explicit target/anchor strategies. Filter graph scope
before candidate admission. Claim pointers at pointerDown so camera input is
blocked before the drag threshold; input owns claim cleanup.

## Rendering, SSR, tests

Keep construction inert and apply initial geometry before client activation.
Saved line anchors seed SSR presentation only when endpoint IDs match. Omit SVG
without usable geometry. Hydration retains keyed DOM. Marker IDs must be unique
across graph instances even when domain IDs repeat.

Bindings retain mechanics only. Presentation comes from app styling or optional
styles.css. No hidden theme defaults or structural DOM updates in adapters.
Minimap palettes and host dimensions remain explicit application choices.

Unit tests live in tests/ut/snapline and browser acceptance in
tests/e2e/snapline. Preserve identity, atomicity, cleanup, cancellation, snapshot
immutability, and both framework boundaries. Test actual DOM/runtime identities,
not only domain attributes or counts. Do not test website pages.

## SolidJS bindings

Solid bindings ship as raw TSX from `/solid` subpath exports. Core owns the
Engine provider; each asset owns its Solid components. Use native Solid
reactivity, contexts, and lifecycle hooks. Solid owns rendered collections;
mutation callbacks update signals/stores synchronously and keyed `<For>`
rendering reconciles items and ghosts. Do not directly mutate their structure.

`bun run check:solid` checks the isolated Solid JSX compilation configuration.
`bun run test:adapters` runs the same package-owned browser specs against native
Svelte, React, and Solid fixtures in `tests/fixtures`. `bun run test:solid`
selects the Solid matrix entries. These fixtures are not a demo gallery.
