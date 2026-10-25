<script lang="ts">
  import AdoptedItems from "./AdoptedItems.svelte";
  import type { SsrFixtureOptions } from "../../../shared/ssr-fixture";
  import type { CameraControl } from "@snap-engine/snapzap";
  import { untrack } from "svelte";
  import type { Engine as CoreEngine } from "@snap-engine/core";
  import { Engine } from "@snap-engine/core/svelte";
  import { Camera, Background } from "@snap-engine/snapzap/svelte";
  import {
    Node,
    Connector,
    ControlledGraph,
    Group,
    ResizeRegion,
  } from "@snap-engine/snapline/svelte";
  import { Container } from "@snap-engine/snapsort/svelte";
  let {
    cameraConfig,
    autoHydrate = false,
    ssr = true,
    initiallyHidden = false,
  }: SsrFixtureOptions = $props();
  let cameraControl = $state.raw<CameraControl | null>(null);
  let currentCameraConfig = $state(untrack(() => cameraConfig));
  let hidden = $state(initiallyHidden);
  let height = $state(600);
  let nodeX = $state(80);
  let groupWidth = $state(180);
  let engine = $state.raw<CoreEngine | null>(null);
  let version = $state(0);
  let graph: ControlledGraph;
</script>

<button id="activate" onclick={() => engine?.hydrate()}>Activate</button>
<button id="rerender" onclick={() => version++}>Rerender {version}</button>
<button
  id="replace-graph"
  onclick={() =>
    graph.setCanonicalGraph({
      lines: [
        { id: "replacement", fromConnectorId: "a:out", toConnectorId: "b:in" },
      ],
    })}>Replace graph</button
>
<button id="reveal" onclick={() => (hidden = false)}>Reveal</button>
<button id="resize" onclick={() => (height = height === 600 ? 500 : 600)}
  >Resize</button
>
<output id="configured-origin"
  >{currentCameraConfig?.initialOrigin ?? "top-left"}</output
>
<output id="camera-ready">{cameraControl ? "ready" : "pending"}</output>
<button
  id="change-origin"
  onclick={() =>
    (currentCameraConfig = {
      ...currentCameraConfig,
      initialOrigin:
        currentCameraConfig?.initialOrigin === "center" ? "top-left" : "center",
    })}>Change origin</button
>
<button
  id="change-geometry"
  onclick={() => {
    nodeX = 140;
    groupWidth = 220;
  }}>Change saved geometry</button
>
<Engine
  {ssr}
  bind:engine
  {autoHydrate}
  style={`height:${height}px;display:${hidden ? "none" : "block"}`}
>
  <Camera bind:cameraControl cameraConfig={currentCameraConfig}>
    <span
      id="world-origin"
      style="position:absolute;left:0;top:0;width:1px;height:1px"
    ></span>
    <Background />
    <ControlledGraph
      bind:this={graph}
      initialGraph={{
        lines: [
          { id: "saved", fromConnectorId: "a:out", toConnectorId: "b:in" },
        ],
      }}
      initialLineGeometry={[
        {
          lineId: "saved",
          fromConnectorId: "a:out",
          toConnectorId: "b:in",
          start: { x: 180, y: 130 },
          end: { x: 420, y: 170 },
        },
      ]}
      onLineChangeRequest={() => []}
    >
      <Node
        id="a"
        x={nodeX}
        y={90}
        width={180}
        height={100}
        elementProps={{ id: "node-a" }}
      >
        Server node A<Connector
          id="a:out"
          name="out"
          rules={{ maxIncoming: 0 }}
        />
        <ResizeRegion handle="se" />
      </Node>
      <Node id="b" x={420} y={170} width={180} height={100}>
        Server node B<Connector
          id="b:in"
          name="in"
          rules={{ maxOutgoing: 0 }}
        />
      </Node>
      <Group
        id="group"
        x={40}
        y={350}
      width={groupWidth}
        height={100}
        title="Saved group"
      />
    </ControlledGraph>
    <Container
      itemId="list"
      style="position:absolute;top:480px"
      config={{
        mode: "swap",
        callbacks: {
          onDragStart: ({ session }) => {
            session.dragVisual = "none";
            session.dropEffect = "none";
          },
          onItemSwap: () => {
            throw new Error("The SSR gesture fixture preserves item order.");
          },
        },
      }}
    >
      <AdoptedItems />
    </Container>
  </Camera>
</Engine>
