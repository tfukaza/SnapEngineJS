# SnapZap

Unified `@snap-engine/snapzap` package with `/svelte` and `/react` bindings.
CameraControl owns optional zoom, pan, and edge-pan interaction; Core owns
coordinate conversion and Engine bindings. Background follows the active camera.
Gesture anchors and cumulative pan state belong to CameraControl. It updates
Core Camera view state; Core has no wheel, pinch, or tracked-pan handlers.

Constructors are inert. Assign the host then call `hydrate()` after the Engine
and runtime parent activate. One CameraControl may be active per Engine.
`dehydrate()` releases input and camera ownership, preserving authored state.
Framework wrappers render ordinary SSR markup and activate through native hooks.
Internal Core binding helpers only handle effect ordering and cleanup.

The `view` property commits a copied world center and absolute zoom with the DOM
transform in one write phase, honoring camera bounds and capability locks.
`subscribeConfig` observes effective configuration assignments independently of
view changes; equivalent recreated option objects do not emit. Consumers replace
`config` when changing options rather than mutating nested properties in place.
Graph-aware fit and optional toolbar motion belong to SnapLine's
`GraphCameraController`, composed with this controller rather than replacing it.

Import Core through published package names. Assets export raw source.
Tests live in `tests/ut/snapzap` and `tests/e2e/snapzap`.

Framework Camera and Background always create and own their runtime objects.
They accept configuration/presentation, not external objects, and expose no
runtime refs. Consumers obtain Engine through useSnapEngine and discover active
CameraControl/Background instances through engine.query. Context is internal
parent/lifecycle plumbing. Core Engine remains the root reference boundary.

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
