---
title: SnapEngine universal assets and hydration
hidden: true
---

# Universal assets and hydration

This document records the implemented lifecycle and package boundaries. Open
work belongs in [TODO.md](../../../TODO.md).

## Goals

Render useful DOM on the server and attach interactivity in the browser.
Constructing Engine or an asset is browser-free, even when another Engine is
already active. Framework markup does not depend on runtime readiness.

| Package | Responsibility |
| --- | --- |
| `@snap-engine/core` | Engine, object lifecycle, input, transforms, stationary coordinate mapping |
| `@snap-engine/core/svelte`, `/react` | Engine component and Engine context |
| `@snap-engine/snapzap` | Optional CameraControl, zoom, pan, edge pan, Background |
| `@snap-engine/snapzap/svelte`, `/react` | Camera and Background components |
| SnapLine | Nodes, connectors, groups, selection, graph topology and line presentation |
| SnapSort | Sortable items, containers and layout-driven dragging |

SnapLine and SnapSort work directly inside Engine with a stationary canvas.
Wrap them in SnapZap Camera when camera interaction is wanted. Neither product
depends on SnapZap; Core's optional edge-pan contract connects drag owners to an
active controller. Engine belongs to Core, and Asset Base is retired.

## Lifecycle

Every CoreObject-derived asset follows the same lifecycle:

- Construction stores identity, configuration, authored geometry and the parent
  reference. It acquires no listeners, observers, recognizers, collision entries,
  frame tasks, live query membership or reverse parent membership.
- `assignDom(element)` / `element = element` records an ElementObject host. It
  does not activate the object. Replacing an active host dehydrates it first.
- `hydrate()` explicitly acquires runtime resources. Engine and runtime parent
  must be active. Repeated calls while active are harmless. Partial acquisition
  rolls back; an ordinary activation error can be corrected and retried.
- `hydrated` describes current activation, not construction or DOM assignment.
- `dehydrate()` releases runtime dependents, input, observers, collision and query
  membership, scheduled work and animation ownership. Authored geometry, metadata,
  identity, parent reference and assigned DOM remain available for reuse.
- `detachElement()` dehydrates and clears the DOM association.
- `destroy()` is terminal and idempotent, including for never-hydrated objects.
  Subclasses release permanent state through protected hooks; Core guarantees
  common cleanup even if a resource hook throws.

Hydrating Engine activates Engine services only. It does not discover or
activate public assets. Asset owners hydrate private auxiliary colliders.
Public descendants are explicitly activated by their caller or framework hook.

Frame tasks belong to one active object lifetime. Deactivation cancels tasks
already copied into a frame's stage snapshot and releases waits for pending
promises. Rehydrating cannot revive old tasks. Late promise settlement remains
observed by the Engine's failure boundary.

Temporary transform parenting is not ownership. Group dragging returns borrowed
nodes to their independent transforms before deactivation. Sortable adapter
commits may replace participant objects without cancelling a successful drop.

```ts
// Server or browser: local authored state only.
const engine = new Engine();
const parent = new ElementObject(engine);
const item = new ElementObject(engine, parent);
item.worldTransform = { x: 80, y: 90 };

// Browser commit: framework already owns and rendered the elements.
engine.assignDom(canvas);
parent.assignDom(parentElement);
item.assignDom(itemElement);
engine.hydrate();
parent.hydrate();
item.hydrate();

// Reversible suspension, then explicit activation of each public object.
parent.dehydrate();
parent.hydrate();
item.hydrate();
```

## Framework ownership

Framework contexts provide actual inert objects during construction. Descendant
components therefore construct their objects naturally from parent context while
rendering ordinary Svelte or React markup. Native mount/layout hooks bind DOM and
activate objects; native cleanup hooks deactivate or dispose them.

A small internal subscription fallback handles child-first effect ordering and
manual Engine activation. It neither controls markup nor introduces a public
Attachment or readiness-wrapper model. React effect replay reuses the same object
and cancels deferred terminal destruction. Abandoned renders acquire no live
resources. Internal package subpaths are unsupported adapter implementation seams.

Application-owned Items retain the existing `item` prop. The binding hydrates and
attaches that exact instance, then detaches it on unmount; it does not destroy it.
The application owns final disposal. Remounting the instance preserves its
identity, metadata and selection.

```text
render component:
    construct inert object once from actual parent context
    provide actual object to descendants
    render authored DOM immediately

native mount hook:
    assign committed DOM
    if runtime parent is active: hydrate object
    otherwise: wait internally for parent activation

native cleanup hook:
    deactivate object and detach DOM
    destroy only objects owned by this component
```

## SSR and initial geometry

Default Engine rendering includes all ordinary children. `autoHydrate={false}`
postpones interaction while retaining useful visible DOM. There is no readiness
component around the content.

`<Engine ssr={false}>` is the explicit client-only option. Server output and the
first client render contain only the Engine shell. Children appear after Engine
activation, including when activation is manual. `ssr` is a construction-time
option; changing it requires remounting Engine.

Node/group transforms and explicit dimensions are framework-rendered. Props
committed before activation become the initial runtime state. After activation,
geometry updates use runtime writes; unrelated framework renders must preserve
user interaction. Fonts, CSS layout, connector anchors and collision dimensions
become authoritative only after browser measurement.

ControlledGraph renders optional saved line geometry from the application
snapshot. Saved endpoints must match the canonical record. Live geometry adopts
the existing SVG when available. Lines without saved positions can render only
after client measurement; nodes and other content remain server-rendered.

Camera renders its initial origin and zoom in CSS, including centered `(0, 0)`.
The first runtime measurement adopts the same view. Hidden canvases defer
viewport-dependent initialization until visible. Resizing, rerendering and
configuration updates do not reset an established interactive camera position.
Only one CameraControl may be active in an Engine; a competing activation fails
before it can replace the current controller.

## Failure and validation

Engine runtime failure remains isolated to its own canvas. Native Svelte/React
state renders the `Aw, Snap (Engine)` fallback; Core does not structurally mutate
framework-owned collections. Replacing the failed Engine starts a fresh lifetime.

Validation covers server construction, silent inactive objects, explicit parent
activation, rollback, input/collision reacquisition, cancellation and remounts.
Browser acceptance covers server DOM identity, manual and automatic activation,
client-only content, camera startup, adopted Items and abandoned React renders.
The existing gesture, graph, failure-isolation and sortable acceptance suites
remain part of the complete validation matrix. Website builds are checked, but
website pages are not browser-test fixtures.

Publishing and registry deprecation remain separate release operations.
