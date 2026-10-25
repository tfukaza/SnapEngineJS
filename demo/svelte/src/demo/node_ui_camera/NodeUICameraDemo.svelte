<script lang="ts">
  import { Engine } from "@snap-engine/core/svelte";
import { Camera } from "@snap-engine/snapzap/svelte";
  import DemoGraph from "../node_ui_demo/DemoGraph.svelte";
  import SimpleNode from "../node_ui_demo/SimpleNode.svelte";

  // The pan button is configurable via ?panButton= so the e2e suite can
  // exercise left / middle / both without a second route.
  const params = new URLSearchParams(globalThis.location?.search ?? "");
  const initialOrigin =
    params.get("origin") === "top-left" ? "top-left" : "center";
  const offsetX = initialOrigin === "center" ? -440 : 0;
  const offsetY = initialOrigin === "center" ? -300 : 0;
  const raw = params.get("panButton");
  const panButton: "left" | "middle" | "both" =
    raw === "middle" || raw === "both" ? raw : "left";
  // ?wheelPan=1 makes an unmodified wheel pan (trackpad two-finger scroll) while
  // ctrl/cmd wheel keeps zooming.
  const wheelPan = params.get("wheelPan") === "1";
</script>

<!--
  SnapLine composed inside a Camera: background drags pan, ctrl/cmd+wheel
  zooms, while node drags and connector-line drags suppress panning via
  global.data.allowCameraControl. The background deliberately does NOT use
  the id "sl-background" so RectSelect (which keys on that id) stays out of
  the way of panning; rubber-band selection under a camera is still an open
  composition question.
-->
<Engine id="node-ui-camera-canvas">
  <Camera
    id="node-ui-camera"
    cameraConfig={{ initialOrigin }}
    wheelZoomModifier="ctrlOrMeta"
    {wheelPan}
    {panButton}
    edgePan={{ enabled: true, edgeDistance: 64, maxSpeed: 720 }}
  >
    <div id="node-ui-camera-layer">
      <div id="nuc-background"></div>
      <DemoGraph>
        <SimpleNode title="Node A" x={120 + offsetX} y={120 + offsetY} />
        <SimpleNode title="Node B" x={440 + offsetX} y={170 + offsetY} />
        <SimpleNode title="Node C" x={280 + offsetX} y={360 + offsetY} />
      </DemoGraph>
    </div>
  </Camera>
</Engine>

<style>
  #node-ui-camera-layer {
    position: absolute;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
  }

  :global(.node) {
    pointer-events: auto;
  }

  #nuc-background {
    position: absolute;
    inset: -4000px;
    pointer-events: auto;
  }
</style>
