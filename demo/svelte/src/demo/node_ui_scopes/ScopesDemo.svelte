<script lang="ts">
  import { Engine } from "@snap-engine/core/svelte";
  import type { Engine as CoreEngine } from "@snap-engine/core";
  import { GraphController, NodeState, LineState, applyLineConnect, applyLineRemove, type LineRecord, type NodeGraphCallbacks } from "@snap-engine/snapline";
  import { NodeGraph, Node, Connector, Line } from "@snap-engine/snapline/svelte";
  import "@snap-engine/snapline/styles.css";
  let engine = $state<CoreEngine | null>(null);
  let scopes = $state.raw<Array<{ id: string; offset: number; lines: readonly LineRecord[] }>>([
    { id: "left", offset: 0, lines: [{ id: "shared-line", fromConnectorId: "out", toConnectorId: "in" }] },
    { id: "right", offset: 400, lines: [{ id: "shared-line", fromConnectorId: "out", toConnectorId: "in" }] },
  ]);
  const nodes = [{ id: "source", offset: 55, connectorId: "out" }, { id: "target", offset: 230, connectorId: "in" }];
  function callbacks(scopeId: string): NodeGraphCallbacks {
    const update = (change: (lines: readonly LineRecord[]) => readonly LineRecord[]) => {
      scopes = scopes.map(scope => scope.id === scopeId ? { ...scope, lines: change(scope.lines) } : scope);
    };
    return {
      createLineId: () => crypto.randomUUID(),
      onLineInsert: event => update(lines => [...lines, { id: event.lineId, fromConnectorId: event.fromConnectorId, toConnectorId: null }]),
      onLineConnect: event => update(lines => applyLineConnect(lines, event)),
      onLineRemove: event => update(lines => applyLineRemove(lines, event)),
    };
  }
  $effect(() => {
    const target = window as Window & { __snaplineScopes?: () => unknown };
    target.__snaplineScopes = () => engine?.query.all(GraphController).map(graph => ({
      scope: graph.element?.getAttribute("data-scope"),
      nodes: graph.query.all(NodeState).map(node => ({ id: node.nodeId, runtimeId: node.id, selected: graph.selection.includes(node) })),
      lines: graph.query.all(LineState).map(line => ({ id: line.lineId, runtimeId: line.id })),
    }));
    return () => { delete target.__snaplineScopes; };
  });
</script>

<Engine bind:engine style="width:800px;height:320px;position:relative;background:#eee">
  {#each scopes as scope (scope.id)}
    <NodeGraph data-scope={scope.id} data-testid={`scope-${scope.id}`} callbacks={callbacks(scope.id)}
      style={`clip-path:${scope.id === "left" ? "inset(0 50% 0 0)" : "inset(0 0 0 50%)"}`}>
      {#each scope.lines as line (line.id)}<Line {...line} />{/each}
      {#each nodes as node (node.id)}
        <Node id={node.id} initialGeometry={{ x: scope.offset + node.offset, y: 100, width: 100, height: 60 }}
          elementProps={{ "data-testid": `${scope.id}-${node.id}`, style: "background:white;border:1px solid black" }}>
          <strong>{scope.id} {node.id}</strong>
          <Connector id={node.connectorId} name={node.id} data={{ testid: `${scope.id}-${node.connectorId}` }}
            className="scope-port" rules={{ maxIncoming: node.id === "source" ? 0 : "unlimited", maxOutgoing: node.id === "target" ? 0 : "unlimited", allowParallel: true }} />
        </Node>
      {/each}
      <output data-testid={`${scope.id}-line-count`} style={`position:absolute;left:${scope.offset + 60}px;top:200px`}>{scope.lines.length}</output>
    </NodeGraph>
  {/each}
</Engine>
<style>
  :global(.scope-port) { width:16px; height:16px; }
</style>
