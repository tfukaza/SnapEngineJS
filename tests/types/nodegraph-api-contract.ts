import type { Engine } from "@snap-engine/core";
import {
  GraphController,
  NodeState,
  ConnectorState,
  type LineConnectEvent,
  type LineRecord,
  type NodeGraphCallbacks,
} from "@snap-engine/snapline";

declare const engine: Engine;
declare const graph: GraphController;
declare const node: NodeState;

const incomplete: LineRecord = {
  id: "drawing",
  fromConnectorId: "source",
  toConnectorId: null,
};
const callbacks: NodeGraphCallbacks = {
  createLineId: () => "new-line",
  canConnect: ({ source, target, displacedLines }) => {
    const from: ConnectorState = source;
    const to: ConnectorState = target;
    const ids: readonly string[] = displacedLines.map((line) => line.id);
    return from !== to && ids.length < 2;
  },
  onLineInsert: ({ lineId, fromConnectorId }) => {
    const record: LineRecord = {
      id: lineId,
      fromConnectorId,
      toConnectorId: null,
    };
    void record;
  },
  onLineConnect: (event: LineConnectEvent) => {
    const target: string = event.nextEndpoints.toConnectorId;
    const previous: string | undefined = event.previousEndpoints?.toConnectorId;
    // @ts-expect-error Event endpoint records are immutable.
    event.nextEndpoints.toConnectorId = "other";
    // @ts-expect-error Displaced records cannot be structurally modified.
    event.displacedLines.push(incomplete);
    void [target, previous];
  },
  onLineRemove: (event) => {
    const ids: readonly string[] = event.lines.map((line) => line.id);
    void ids;
  },
};
new GraphController(engine, null, {
  adapter: { commit: (change) => change() },
  callbacks,
});
new NodeState(engine, graph, { id: "node", initialGeometry: { x: 0, y: 0 } });
new ConnectorState(engine, node, { id: "port", name: "port" });
// @ts-expect-error Every node declaration must supply an application domain ID.
new NodeState(engine, graph, { initialGeometry: { x: 0, y: 0 } });
// @ts-expect-error Every connector declaration must supply an application domain ID.
new ConnectorState(engine, node, { name: "port" });
// @ts-expect-error One-shot geometry is explicit on construction.
new NodeState(engine, graph, { id: "node" });
// @ts-expect-error A complete line declaration always names its target or explicitly uses null.
graph.declareLine({ id: "line", fromConnectorId: "source" });
