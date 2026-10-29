# @snap-engine/snapline

Scoped node-graph interaction for SnapEngine, with framework-neutral TypeScript
and Svelte/React bindings in one raw-source package.

```sh
npm install @snap-engine/core @snap-engine/snapline
```

Import primitives from @snap-engine/snapline and framework components from
@snap-engine/snapline/svelte or @snap-engine/snapline/react. Add the optional
framework peers and SnapZap when using its camera controls.

NodeGraph establishes an explicit graph scope. Applications render keyed node,
connector, and line collections and own all data, persistence, and history.
The Engine handles smooth movement, resizing, measurements, collision, and SVG
property updates through its staged queues. Frameworks own structural DOM.

Use persistent IDs as collection keys and supply those IDs to components too.
React keys are not component props. Keep the same keys and component types
through connection, reconnection, and undo/redo to retain DOM/runtime identities.

Configure named synchronous render handlers: onLineInsert adds an incomplete
record, onLineConnect updates endpoints and removes displaced records atomically,
and onLineRemove removes records. createLineId supplies application IDs for new
gestures; canConnect rejects before mutation. Optional applyLineConnect and
applyLineRemove helpers preserve custom fields and untouched record references.

Ordinary application changes edit collections directly without callback echoes.
Use graph.commit for coordinated collection and geometry changes. Persist your
own records alongside graph.captureGeometry(); restore geometry in place without
remounting the graph.

Typed runtime access uses graph.query or engine.query, not component refs or
live states in application data. Headless graph tools include rectangle
selection, nested groups, placement, minimaps, and SnapZap camera fitting.

Components retain mechanical styling only. Import the optional example skin
explicitly or supply your own port, line, and node presentation:

```ts
import "@snap-engine/snapline/styles.css";
```

See [setup](../../docs/snapline/introduction/01_setup.mdx),
[NodeGraph](../../docs/snapline/reference/svelte/node-graph.mdx), and
[architecture](../../docs/snapline/design/current-architecture.md).

## SolidJS

Import native components and their prop types from `@snap-engine/snapline/solid`,
with `Engine` from `@snap-engine/core/solid`. Install `solid-js` and compile raw
TSX with Solid's compiler. Use native `class`, CSS object styles, and synchronous
signal/store updates for framework-owned collections. SSR and hydration are
supported. See the [Solid API](../../docs/snapline/reference/solid/index.mdx).
