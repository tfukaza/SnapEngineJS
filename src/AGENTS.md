# Core Engine Source Directory

## Overview

The `src/` directory contains the core SnapEngine library - a framework-agnostic interactivity engine for DOM-based applications.

**Package:** `@snap-engine/core`
**Build output:** `dist/`
**Build tool:** Bun with TypeScript declaration emission

## Directory Structure

```
src/
├── index.ts          # Public API exports
├── engine.ts         # Engine class
├── global.ts         # GlobalManager singleton
├── frame-controller.ts # Engine-owned frame callbacks
├── object.ts         # CoreObject, BaseObject & ElementObject
├── object-transform.ts # Local/world transform composition and cache revision
├── object-events.ts  # Object-owned input, DOM, and camera slots
├── frame-task.ts     # Scheduled tasks, queue types, and stage contracts
├── callback-slots.ts # Named callbacks and private ordered registrations
├── runtime-events.ts # Private cross-module observation plumbing
├── svelte/           # Engine binding and context
├── react/            # Engine binding and context
├── internal/         # Unsupported cross-package binding lifecycle support
├── camera.ts         # Camera system
├── input.ts          # Input handling
├── collision.ts      # Collision detection (optional)
├── geometry.ts       # Shared geometry types and pure helpers
├── layout.ts         # Public layout entry point (optional)
├── layout/           # Measured geometry, flow/slots, and cached resolution plans
├── animation.ts      # Animation system (optional)
├── debug.ts          # Debug renderer (optional)
└── util.ts           # Utilities
```

**Note:** Asset components (Camera control, Background, Node UI, Drag-and-drop) have been moved to `assets/` workspace packages.

## Entry Points

Derived from `package.json` exports by `scripts/build.ts`:

- **Main:** `index.ts` → `dist/index.mjs`
  - Core exports: Engine, BaseObject, ElementObject, Camera, input types, utilities
- **Animation:** `animation.ts` → `dist/animation.mjs`
  - AnimationObject, AnimationGroup
- **Collision:** `collision.ts` → `dist/collision.mjs`
  - CollisionEngine, RectCollider, CircleCollider, etc.
- **Geometry:** `geometry.ts` → `dist/geometry.mjs`
  - Point, Size, Rect, Edges, Bounds, BoxModel, ElementBox types
  - Pure rect/box-model helpers (intersection, content box, projection)
- **Layout:** `layout.ts` → `dist/layout.mjs`
  - createLayoutResolutionPlan, LayoutNode, flow and slot (grid) backends
- **Debug:** `debug.ts` → `dist/debug.mjs`
  - DebugRenderer

## Module Overview

### `index.ts`

Public API entry point. All external-facing exports.

**Main exports:**

- `Engine`, `BaseObject`, `ElementObject`, `Camera`, and the `FrameController`
  interface
- Input types (DragEventPayload, PointerDownEventPayload, etc.)
- Utilities (measureElementBox, mergeDefined)

### `engine.ts`

Engine class - main orchestrator for a container.

**Responsibilities:**

- Manages container DOM and camera
- Holds collision engine and debug renderer
- Owns one `FrameController` for synchronous frame-start callbacks
- Processes render stages

### `global.ts`

GlobalManager singleton - central coordinator.

**Responsibilities:**

- 6-stage render pipeline (READ_1, WRITE_1, READ_2, WRITE_2, READ_3, WRITE_3)
- Frame-controller processing before each `READ_1` queue snapshot
- requestAnimationFrame loop
- Engine instance registry
- Global object table
- Shared state

### `frame-controller.ts`

Public callback interface and Engine-owned implementation for work that must
share SnapEngine's single animation-frame clock. Consumers obtain it from
`engine.frameController`; they do not construct or replace it.

**FrameController:**

- Runs callbacks synchronously at `IDLE`, before `READ_1` is snapshotted
- Passes through the shared browser animation-frame timestamp
- Uses snapshot iteration; new callbacks begin on the next tick
- Named `callbacks[key] = { callback, signal? }` entries support null removal and `AbortSignal` cleanup
- Aborts all callbacks before Engine input teardown
- Retires the owning Engine on thrown errors or returned thenable rejections;
  other Engines continue through the shared frame loop

### `object.ts`

Core entity classes.

All assets construct inert. `hydrate()` requires an active Engine and parent,
acquires runtime resources, and rolls back partial activation on failure.
`dehydrate()` releases dependents and resources while retaining authored state
and DOM references. `destroy()` is terminal. Engine activation does not
automatically activate public assets. Framework mount hooks activate bindings;
an internal ordering fallback retries when an ancestor activates later.

**BaseObject:**

- Transform properties
- Parent-child hierarchy
- Event subscriptions
- Render stage queueing
- One idempotent `destroy()` template with guaranteed Core cleanup; subclasses
  release terminal resources through `destroyResources()` before deactivation
- `hydrateResources()` / `dehydrateResources()` own reversible runtime work

**ElementObject:**

- Extends BaseObject
- DOM assignment records the host without activating it; replacement deactivates
- DOM element management
- DOM property caching
- Transform modes

### `camera.ts`

Camera and coordinate systems.

**Coordinate spaces:**

- Screen (browser viewport)
- Camera (container-relative)
- World (scene coordinates)

Inside the camera layer one world unit is one CSS pixel, so computed CSS
lengths (margins, padding, borders, inline `width`/`translate`) are already
world-space. Only values read from `getBoundingClientRect()` are screen-space;
`measureElementBox` maps the client rect's origin and size into world space
and keeps the raw client rect as `ElementBox.screen`. A measurement divides by
the camera's current zoom, so camera state and its painted transform must
change in the same commit (CameraControl paints synchronously when a write is
legal and defers programmatic changes requested during a read stage).

**Features:**

- Coordinate conversions
- View state, zoom, and bounds; gesture interpretation belongs to SnapZap
- Transform management

### `input.ts`

Unified input handling.

**InputControl:**

- Container-level events
- Mouse and touch normalization
- Optional recognizer installation through `input.use(...)` and shared asset acquisition through `input.acquire(...)`
- Object DOM ownership lookup
- Native pointer capture for DOM-backed owners
- Logical capture for untrusted constructed pointer streams only when native
  capture rejects with `NotFoundError`
- Generic native capture/owner-transfer primitives used by optional gestures
- Targeted leaf-to-root object bubbling followed by global fan-out

**Event types:**

- keyDown
- pointerDown, pointerMove, pointerUp
- mouseWheel
- dragStart, drag, dragEnd
- pinchStart, pinch, pinchEnd
- swipe

### `gestures.ts`

Optional `@snap-engine/core/gestures` entry: drag, pinch, and swipe recognition.
Object groups require the same starting owner; global groups span unclaimed
contacts across objects. Targeted recognition runs before global recognition.
Contact-count transitions cancel derived sessions without cancelling raw input.
Gesture capture is shared across scopes. Assets acquire and release their own
references; application configurations must precede asset defaults.
Engine-wide callbacks use `engine.event.global`; objects retain
`event.input` and `event.global`. Virtual pointers are deferred.

### `geometry.ts`

The one geometry vocabulary for core and every asset package. Pure: no DOM
reads, no Camera, no imports. Every other core module (and every asset)
describes points, rects, edges, and box models with these types instead of
declaring its own shapes. The collision engine's allocation-free scalar
kernels live here too, so collision and geometry share one implementation.

### `layout.ts` and `layout/`

The public entry point explicitly exports layout contracts and implementations
from `layout/`. It simulates layout over a stable tree of measured boxes
(`LayoutNode`) without reading the DOM. SnapSort's drop prediction is the main
consumer.

- `model.ts` owns public contracts and shared placement entries.
- `measurement.ts` owns coordinate helpers, visual lines, inferred metrics,
  and measurement tolerances.
- `flow.ts` accumulates entries into wrapped lines using calibrated capacity.
- `slots.ts` infers grid tracks and projects entries into measured slots.
- `plan.ts` prepares each eligible node once, caches dimensions, and dispatches
  candidate queries to the appropriate backend.

Internal modules import each other directly, and their only dependency outside
the layout subsystem is `geometry.ts`. Caller-owned nodes remain unchanged for
the lifetime of a plan. Cached derived data is frozen; query maps and their
positions are fresh on each call.

### `collision.ts`

Collision detection system. Geometric predicates (`rectsIntersect`,
`pointIntersectsRect`, ...) are imported from `geometry.ts`.

**CollisionEngine:**

- Frame-based detection
- State tracking
- Collision callbacks
- Synchronous ordered `queryPoint(...)` against current transforms

**Collider shapes:**

- RectCollider
- CircleCollider
- PointCollider

### `animation.ts`

Web Animations API wrapper.

**AnimationObject:**

- CSS property animation
- Custom variables
- Easing per keyframe

**AnimationGroup:**

- Simultaneous playback control; time/progress reads use the first member

### `debug.ts`

Visual debugging overlay.

**Features:**

- Canvas-based rendering
- Object bounding boxes
- Collider visualization
- Custom debug markers

### `util.ts`

Utility functions for DOM operations and transforms.

## Render Pipeline

Frame-start controller processing followed by a 6-stage pipeline preventing
layout thrashing:

0. **FrameController** - Synchronous application updates while `IDLE`
1. **READ_1** - Primary DOM reads
2. **WRITE_1** - Primary DOM writes
3. **READ_2** - Secondary reads
4. **WRITE_2** - Transform updates
5. **READ_3** - Final reads
6. **WRITE_3** - Final writes

Frame callbacks are deliberately not awaited. They must perform any
frame-critical mutation synchronously; promise continuations enqueue future
work rather than joining the current frame. Because callbacks run before the
first queue snapshot, tasks they schedule may participate in all six stages of
the current frame.

**Usage:**

```typescript
object.schedule(callback, { stage: "READ_1" });
object.schedule(callback, { stage: "WRITE_2" });
```

**Stage guards:** writes (`writeDom`, `writeTransform`, `writeTransformRecursive`)
are legal in the three WRITE stages _and_ at `IDLE` — the gap between frames,
where pointer handlers run — because a style write only invalidates layout.
`readDom` permits `IDLE` with a warning; `readDomRecursive` requires a READ
stage. Both force layout, so reading at `IDLE` can thrash. Calling a write synchronously from an input handler
is therefore supported; calling a recursive read there is not.

## Build Configuration

**Entry points (`scripts/build.ts`, derived from package exports):**

- index (main)
- debug (optional)
- animation (optional)
- collision (optional)
- geometry (optional)
- layout (optional)

**TypeScript:** Declarations generated to `dist/` by the TypeScript compiler

**Output:** ES modules (.mjs)

## Package Structure

The published package ships raw TypeScript: `package.json` `exports` map each
entry (`.`, `./animation`, `./collision`, `./debug`, `./geometry`,
`./layout`) to its `src/*.ts` file, and `"sideEffects": false` lets bundlers
drop unused modules. `bun run build` still produces ES bundles with shared chunks and declaration modules in `dist/`, which
verifies the published source entries build cleanly.

## Import Patterns

**External consumers:**

```typescript
import { Engine, ElementObject } from "@snap-engine/core";
import { AnimationObject } from "@snap-engine/core/animation";
import { RectCollider } from "@snap-engine/core/collision";
import { contentRect, type Rect } from "@snap-engine/core/geometry";
import { DebugRenderer } from "@snap-engine/core/debug";
```

**Asset packages:**
Must use package imports, never relative paths:

```typescript
// ✅ Correct
import { Engine } from "@snap-engine/core";

// ❌ Wrong
import { Engine } from "../../../src/index";
```

## Key Principles

- **Framework-agnostic:** Works with vanilla JS, React, Svelte, etc.
- **Raw-source package:** Exports `src/*.ts` directly; `dist/` is a build check
- **Stage-based rendering:** Prevents layout thrashing
- **Single render loop:** All engines share one RAF loop
- **Optional features:** Collision, animation, debug, geometry, and layout are separate imports

## Notes

- This is the only built package in the monorepo
- Asset packages import from this as `@snap-engine/core`
- TypeScript path mappings in asset packages point to `src/` for development
- Published packages export source; `dist/` is a local build check only

For API documentation, see `docs/` directory.

### Active camera observation

`engine.event.camera.viewChanged` and `object.event.camera.viewChanged`
observe effective view changes independently of input. Core dispatches the engine
slot first, then active object slots; assignment/null and hydration manage object
subscriptions. `Camera.viewSnapshot` copies viewport CSS dimensions, zoom, and
visible world bounds without layout reads. Observers choose their scheduling
stage; invalidation does not promise completed DOM painting. CameraControl keeps
its existing state/transform commit contract.

### Callback API boundaries

Public event hooks use property assignment. Object input/global/DOM/camera hooks
are single callback slots; container events are named dictionaries under
`engine.event.container.{assigned,resized,moved}`. Frame callbacks are named
records under `engine.frameController.callbacks`. Assignment replaces a slot;
null removes it. Frame records optionally carry an AbortSignal.

Internal lifecycle, container, camera, and raw-input observers live behind
private state and `runtime-events.ts`. Framework bindings and asset integrations
may import the unsupported helpers through `@snap-engine/core/internal`.
Application slots cannot overwrite private engine service registrations.
`createEventCallbackProxy` is internal; it is not a root export.

Scheduling accepts work directly through `schedule(callback, { stage, taskId })`
and `FrameTask.addCallback`. These are work APIs rather than event subscriptions.


## Runtime object discovery

Engine.query owns typed active-only discovery (get/all/subscribe) across Core
and assets. CoreObject owns generated readonly runtime id and lifecycle
publication. Complete active ancestry is required; remove membership before
teardown callbacks. Camera follows the active engine slot. Scheduler indexes
are internal and do not define public discovery. Both bindings expose
useSnapEngine; framework-owned asset objects use queries instead of output refs.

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
