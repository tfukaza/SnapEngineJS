# SnapZap

Optional zoom and pan controls for SnapEngine.

```svelte
<script>
  import { Engine } from "@snap-engine/core/svelte";
  import { Camera, Background } from "@snap-engine/snapzap/svelte";
</script>

<Engine>
  <Camera cameraConfig={{ initialOrigin: "center" }}>
    <Background />
    <div>World content</div>
  </Camera>
</Engine>
```

React exports the same components from `/react`. Use SnapLine or SnapSort inside
an Engine directly for a stationary canvas, or inside Camera for pan and zoom.
All content renders on the server by default. Set `ssr={false}` on Engine for a
client-only subtree; it appears after Engine activation.

The framework-neutral entry exports `CameraControl` and `Background`. Construct
them without browser APIs, assign their elements, then explicitly `hydrate()`.
Only one camera controller can be active per Engine.

## SolidJS

Import native components and their prop types from `@snap-engine/snapzap/solid`,
with `Engine` from `@snap-engine/core/solid`. Install `solid-js` and compile raw
TSX with Solid's compiler. Use native `class`, CSS object styles, and synchronous
signal/store updates for framework-owned collections. SSR and hydration are
supported. See the [Solid API](../../docs/snapzap/reference/solid/index.mdx).
