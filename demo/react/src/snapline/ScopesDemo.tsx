import { useEffect, useState } from "react";
import { Engine } from "@snap-engine/core/react";
import type { Engine as CoreEngine } from "@snap-engine/core";
import {
  GraphController,
  NodeState,
  LineState,
  applyLineConnect,
  applyLineRemove,
  type LineRecord,
  type NodeGraphCallbacks,
} from "@snap-engine/snapline";
import { NodeGraph, Node, Connector, Line } from "@snap-engine/snapline/react";
import "@snap-engine/snapline/styles.css";

/** Exercises two independently keyed scopes in one shared Engine/world plane. */
function Scope({ name, offset }: { name: string; offset: number }) {
  const [lines, setLines] = useState<readonly LineRecord[]>([
    { id: "shared-line", fromConnectorId: "out", toConnectorId: "in" },
  ]);
  const callbacks: NodeGraphCallbacks = {
    createLineId: () => crypto.randomUUID(),
    onLineInsert: (event) =>
      setLines((current) => [
        ...current,
        {
          id: event.lineId,
          fromConnectorId: event.fromConnectorId,
          toConnectorId: null,
        },
      ]),
    onLineConnect: (event) =>
      setLines((current) => applyLineConnect(current, event)),
    onLineRemove: (event) =>
      setLines((current) => applyLineRemove(current, event)),
  };
  const nodes = [
    { id: "source", x: offset + 55, connectorId: "out" },
    { id: "target", x: offset + 230, connectorId: "in" },
  ];
  return (
    <NodeGraph
      data-scope={name}
      data-testid={`scope-${name}`}
      callbacks={callbacks}
      style={{
        clipPath: name === "left" ? "inset(0 50% 0 0)" : "inset(0 0 0 50%)",
      }}
    >
      {lines.map((line) => (
        <Line key={line.id} {...line} />
      ))}
      {nodes.map((node) => (
        <Node
          key={node.id}
          id={node.id}
          initialGeometry={{ x: node.x, y: 100, width: 100, height: 60 }}
          elementProps={{ "data-testid": `${name}-${node.id}` }}
          style={{ background: "white", border: "1px solid black" }}
        >
          <strong>
            {name} {node.id}
          </strong>
          <Connector
            id={node.connectorId}
            name={node.id}
            data={{ testid: `${name}-${node.connectorId}` }}
            rules={{
              maxIncoming: node.id === "source" ? 0 : "unlimited",
              maxOutgoing: node.id === "target" ? 0 : "unlimited",
              allowParallel: true,
            }}
            style={{ width: 16, height: 16 }}
          />
        </Node>
      ))}
      <output
        data-testid={`${name}-line-count`}
        style={{ position: "absolute", left: offset + 60, top: 200 }}
      >
        {lines.length}
      </output>
    </NodeGraph>
  );
}

export function ScopesDemo() {
  const [engine, setEngine] = useState<CoreEngine | null>(null);
  useEffect(() => {
    const target = window as Window & { __snaplineScopes?: () => unknown };
    target.__snaplineScopes = () =>
      engine?.query.all(GraphController).map((graph) => ({
        scope: graph.element?.getAttribute("data-scope"),
        nodes: graph.query
          .all(NodeState)
          .map((node) => ({
            id: node.nodeId,
            runtimeId: node.id,
            selected: graph.selection.includes(node),
          })),
        lines: graph.query
          .all(LineState)
          .map((line) => ({ id: line.lineId, runtimeId: line.id })),
      }));
    return () => {
      delete target.__snaplineScopes;
    };
  }, [engine]);
  return (
    <Engine
      ref={setEngine}
      style={{
        width: 800,
        height: 320,
        position: "relative",
        background: "#eee",
      }}
    >
      <Scope name="left" offset={0} />
      <Scope name="right" offset={400} />
    </Engine>
  );
}
