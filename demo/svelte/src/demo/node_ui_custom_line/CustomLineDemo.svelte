<script lang="ts">
  import { Engine } from "@snap-engine/core/svelte";
  import type { Engine as CoreEngine } from "@snap-engine/core";
  import { GraphController, LineState, NodeState, applyLineConnect, applyLineRemove, type LineRecord, type LineGeometrySnapshot, type NodeGraphCallbacks } from "@snap-engine/snapline";
  import { NodeGraph, Node, Connector, Line } from "@snap-engine/snapline/svelte";
  import "@snap-engine/snapline/styles.css";

  type Presentation = { color: string; pathVersion: number; labelVersion: number };
  const initialPresentation: Presentation = { color: "#d33", pathVersion: 0, labelVersion: 0 };
  const nodes = [
    { id: "custom-source", port: "custom-out", x: 60, y: 80, source: true },
    { id: "custom-target", port: "custom-in", x: 400, y: 140, source: false },
    { id: "other-source", port: "other-out", x: 60, y: 260, source: true },
    { id: "other-target", port: "other-in", x: 400, y: 260, source: false },
  ];
  let engine = $state<CoreEngine | null>(null);
  let version = $state(0);
  let lines = $state.raw<readonly LineRecord[]>([
    { id: "custom-line", fromConnectorId: "custom-out", toConnectorId: "custom-in", payload: initialPresentation },
    { id: "other-line", fromConnectorId: "other-out", toConnectorId: "other-in" },
  ]);
  const presentation = $derived((lines.find(line => line.id === "custom-line")?.payload ?? initialPresentation) as Presentation);
  let svg = $state<SVGSVGElement>();
  let path = $state<SVGPathElement>();
  let label = $state<HTMLDivElement>();
  const writerCalls = { count: 0 };
  const readiness = { current: false };
  const geometryWriter = $derived.by(() => {
    const pathVersion = presentation.pathVersion;
    const labelVersion = presentation.labelVersion;
    return (geometry: LineGeometrySnapshot): void => {
      if (!svg || !path || !label) return;
      writerCalls.count++;
      svg.style.transform = `translate3d(${geometry.start.x}px,${geometry.start.y}px,0)`;
      path.setAttribute("d", `M0 0 L${geometry.delta.x} ${geometry.delta.y}`);
      path.setAttribute("data-painted-version", String(pathVersion));
      label.style.transform = `translate3d(${geometry.start.x + geometry.delta.x / 2}px,${geometry.start.y + geometry.delta.y / 2}px,0)`;
      label.setAttribute("data-painted-version", String(labelVersion));
    };
  });
  const callbacks: NodeGraphCallbacks = {
    createLineId: () => crypto.randomUUID(),
    onLineInsert: event => { lines = [...lines, { id: event.lineId, fromConnectorId: event.fromConnectorId, toConnectorId: null }]; },
    onLineConnect: event => { lines = applyLineConnect(lines, event); },
    onLineRemove: event => { lines = applyLineRemove(lines, event); },
  };

  /** Replaces only the custom connection's presentation payload. */
  function updatePresentation(change: Partial<Presentation>): void {
    lines = lines.map(line => line.id === "custom-line" ? { ...line, payload: { ...(line.payload as Presentation), ...change } } : line);
  }
  // Webfonts can move ports without changing the fixed node size.
  // The application explicitly refreshes geometry after font layout settles.
  $effect(() => {
    const current = engine;
    if (!current) return;
    let live = true;
    const stop = current.query.subscribe(GraphController, () => {
      const graph = current.query.get(GraphController);
      if (!graph) return;
      void document.fonts.ready.then(() => {
        if (!live || !graph.hydrated) return;
        graph.schedule(() => {
          current.camera?.updateViewportBounds();
          for (const node of graph.query.all(NodeState)) node.scheduleGeometryUpdate();
          graph.schedule(() => {
            graph.schedule(() => { if (live) readiness.current = true; }, { stage: "WRITE_3", taskId: "custom-fonts-ready" });
          }, { stage: "READ_1", taskId: "custom-fonts-measured" });
        }, { stage: "READ_1", taskId: "custom-fonts-invalidate" });
      });
    });
    return () => { live = false; readiness.current = false; stop(); };
  });

  $effect(() => {
    const target = window as Window & { __snaplineCustomLine?: () => unknown };
    target.__snaplineCustomLine = () => {
      const graph = engine?.query.get(GraphController);
      return {
        geometryReady: readiness.current,
        lineRuntimeId: graph?.query.all(LineState).find(line => line.lineId === "custom-line")?.id,
        otherLineRuntimeId: graph?.query.all(LineState).find(line => line.lineId === "other-line")?.id,
        sourceRuntimeId: graph?.query.all(NodeState).find(node => node.nodeId === "custom-source")?.id,
        otherNodeRuntimeId: graph?.query.all(NodeState).find(node => node.nodeId === "other-source")?.id,
        writerCalls: writerCalls.count, presentation,
      };
    };
    return () => { delete target.__snaplineCustomLine; };
  });
</script>

<button onclick={() => updatePresentation({ color: presentation.color === "#d33" ? "#36c" : "#d33" })}>Change line style</button>
<button onclick={() => updatePresentation({ pathVersion: presentation.pathVersion + 1 })}>Replace custom path</button>
<button onclick={() => updatePresentation({ labelVersion: presentation.labelVersion + 1 })}>Replace custom label</button>
<button onclick={() => version++}>Unrelated rerender {version}</button>
<Engine bind:engine style="width:620px;height:380px;position:relative;background:#eee">
  <NodeGraph {callbacks}>
    {#each lines as line (line.id)}
      {#if line.id === "custom-line"}
        <Line {...line} {geometryWriter}>
          <svg bind:this={svg} data-testid="custom-svg" data-line-id={line.id} width="4" height="4" style="position:absolute;left:0;top:0;overflow:visible;pointer-events:none">
            {#key presentation.pathVersion}<path bind:this={path} data-testid="custom-path" fill="none" stroke={presentation.color} stroke-width={3} />{/key}
          </svg>
          {#key presentation.labelVersion}<div bind:this={label} data-testid="custom-label" style="position:absolute;left:0;top:0;pointer-events:none">Connection {presentation.labelVersion}</div>{/key}
        </Line>
      {:else}<Line {...line} />{/if}
    {/each}
    {#each nodes as node (node.id)}
      <Node id={node.id} initialGeometry={{ x: node.x, y: node.y, width: 100, height: 60 }} elementProps={{ "data-testid": node.id, style: `background:${version % 2 ? "#fff8cc" : "white"};border:1px solid black` }}>
        <strong>{node.id}</strong>
        <Connector id={node.port} name={node.port} rules={{ maxIncoming: node.source ? 0 : "unlimited", maxOutgoing: node.source ? "unlimited" : 0, allowParallel: true }} data={{ testid: node.port }} className="custom-demo-port" />
      </Node>
    {/each}
  </NodeGraph>
</Engine>
<style>
  :global(.custom-demo-port) { width:16px; height:16px; }
</style>
