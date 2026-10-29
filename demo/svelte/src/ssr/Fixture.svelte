<script lang="ts">
  import AdoptedItems from "./AdoptedItems.svelte";
  import type { SsrFixtureOptions } from "../../../shared/ssr-fixture";
  import { CameraControl } from "@snap-engine/snapzap";
  import { untrack } from "svelte";
  import type { Engine as CoreEngine } from "@snap-engine/core";
  import { Engine } from "@snap-engine/core/svelte";
  import { Camera, Background } from "@snap-engine/snapzap/svelte";
  import {
    Node,
    Connector,
    NodeGraph,
    Line,
    Group,
    ResizeRegion,
    CameraControls,
    GraphCamera,
  } from "@snap-engine/snapline/svelte";
  import { GraphController, NodeState } from "@snap-engine/snapline";
  import { Container } from "@snap-engine/snapsort/svelte";
  let {
    cameraConfig,
    autoHydrate = false,
    ssr = true,
    initiallyHidden = false,
    multipleGraphs = false,
  }: SsrFixtureOptions = $props();
  let cameraControl = $state.raw<CameraControl | null>(null);
  let currentCameraConfig = $state(untrack(() => cameraConfig));
  let hidden = $state(initiallyHidden);
  let height = $state(600);
  let nodeX = $state(80);
  let groupWidth = $state(180);
  let engine = $state.raw<CoreEngine | null>(null);
  let version = $state(0);
  let dragCount = $state(0);
  let document = $state({ lines: [{ id: "saved", fromConnectorId: "a:out", toConnectorId: "b:in" }] });
  $effect(() => { if (!engine) return; return engine.query.subscribe(CameraControl, () => { cameraControl = engine?.query.get(CameraControl) ?? null; }); });
  const savedLineGeometry: import("@snap-engine/snapline").SavedLineGeometry[] = [
        {
          lineId: "saved",
          fromConnectorId: "a:out",
          toConnectorId: "b:in",
          start: { x: 180, y: 130 },
          end: { x: 420, y: 170 },
        },
      ];
</script>

<button id="replace-graph-via-query" onclick={() => { document = { lines: [{ id: "replacement", fromConnectorId: "a:out", toConnectorId: "b:in" }] }; }}>Replace via query</button>
<button id="observe-node-drag" onclick={() => {
  const node = engine?.query.all(NodeState).find(state => state.nodeId === "a");
  if (node) node.callbacks.onDrag = () => { dragCount++; };
}}>Observe node drag</button>
<output id="node-drag-count">{dragCount}</output>
<button id="reactivate-camera" onclick={() => { cameraControl?.dehydrate(); cameraControl?.hydrate(); }}>Reactivate camera</button>
<button id="activate" onclick={() => engine?.hydrate()}>Activate</button>
<button id="rerender" onclick={() => version++}>Rerender {version}</button>
<button
  id="replace-graph"
  onclick={() => {
    document = {
      lines: [
        { id: "replacement", fromConnectorId: "a:out", toConnectorId: "b:in" },
      ],
    };
  }}>Replace graph</button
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
    engine?.query.get(GraphController)?.restoreGeometry({ nodes: [
      { nodeId: "a", geometry: { x: 140, y: 90, width: 180, height: 100 } },
      { nodeId: "group", geometry: { x: 40, y: 350, width: 220, height: 100 } },
    ], lines: [] });
  }}>Change saved geometry</button
>
<Engine
  {ssr}
  bind:engine
  {autoHydrate}
  style={`height:${height}px;display:${hidden ? "none" : "block"}`}
>
  <NodeGraph>
<Camera cameraConfig={currentCameraConfig}>
    <span
      id="world-origin"
      style="position:absolute;left:0;top:0;width:1px;height:1px"
    ></span>
    <Background />
    {#each document.lines as line (line.id)}<Line {...line} initialGeometry={savedLineGeometry.find(saved => saved.lineId === line.id)} />{/each}
      <Node initialGeometry={{ x: nodeX, y: 90, width: 180, height: 100 }}
        id="a"


        elementProps={{ id: "node-a" }}
      >
        Server node A<Connector
          id="a:out"
          name="out"
          rules={{ maxIncoming: 0 }}
        />
        <ResizeRegion handle="se" />
      </Node>
      <Node initialGeometry={{ x: 420, y: 170, width: 180, height: 100 }} id="b"    >
        Server node B<Connector
          id="b:in"
          name="in"
          rules={{ maxOutgoing: 0 }}
        />
      </Node>
      <Group initialGeometry={{ x: 40, y: 350, width: groupWidth, height: 100 }}
        id="group"


        title="Saved group"
      />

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
  <GraphCamera config={{ zoomStep: 0.15, fitPadding: 32, maxFitZoom: 1 }} />
  <CameraControls
    actions={["zoomOut", "fit", "zoomIn"]} label="Saved graph view"
    style="position:absolute;right:12px;bottom:12px" />
</NodeGraph>
  {#if multipleGraphs}
    <NodeGraph data-testid="ssr-second-graph">
      <Line id="saved" fromConnectorId="a:out" toConnectorId="b:in" initialGeometry={savedLineGeometry[0]} />
      <Node id="a" initialGeometry={{ x: 70, y: 290, width: 120, height: 60 }}>
        Second graph A<Connector id="a:out" name="out" rules={{ maxIncoming: 0 }} />
      </Node>
      <Node id="b" initialGeometry={{ x: 330, y: 290, width: 120, height: 60 }}>
        Second graph B<Connector id="b:in" name="in" rules={{ maxOutgoing: 0 }} />
      </Node>
    </NodeGraph>
  {/if}
</Engine>
