# SnapZap

Unified `@snap-engine/snapzap` package with `/svelte` and `/react` bindings.
CameraControl owns optional zoom, pan, and edge-pan interaction; Core owns
coordinate conversion and Engine bindings. Background follows the active camera.

Constructors are inert. Assign the host then call `hydrate()` after the Engine
and runtime parent activate. One CameraControl may be active per Engine.
`dehydrate()` releases input and camera ownership, preserving authored state.
Framework wrappers render ordinary SSR markup and activate through native hooks.
Internal Core binding helpers only handle effect ordering and cleanup.

Import Core through published package names. Assets export raw source.
Tests live in `tests/ut/snapzap` and `tests/e2e/snapzap`.
