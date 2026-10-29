import { BaseObject, Camera, CoreObject, type Engine } from "@snap-engine/core";
import {
  ConnectorState,
  GraphCameraController,
  GraphController,
  LineState,
  NodeState,
  PlacementController,
  type PlacementSnapshot,
} from "@snap-engine/snapline";

declare const engine: Engine;
declare const runtimeId: string;
declare const object: CoreObject;
declare const node: NodeState;
declare const connector: ConnectorState;
declare const line: LineState;
declare const camera: Camera;

interface Payload {
  label: string;
  nodeType: "note" | "operation";
}

const optionalNode: NodeState | null = engine.query.get(NodeState, runtimeId);
const optionalCamera: Camera | null = engine.query.get(Camera);
const objects: readonly CoreObject[] = engine.query.all(CoreObject);
const nodes: readonly NodeState[] = engine.query.all(NodeState);
const stop = engine.query.subscribe(NodeState, (current) => {
  const inferred: readonly NodeState[] = current;
  void inferred;
});
stop();

class ApplicationObject extends BaseObject {
  applicationValue = 1;
}
const customObject: ApplicationObject | null =
  engine.query.get(ApplicationObject);
const customValue: number | undefined = customObject?.applicationValue;

// Instantiation expressions retain the application's payload type at discovery.
const placement = engine.query.get(PlacementController<Payload>);
const typedPlacement: PlacementController<Payload> | null = placement;
const placements = engine.query.all(PlacementController<Payload>);
const typedPlacements: readonly PlacementController<Payload>[] = placements;
placement?.begin(
  { label: "New note", nodeType: "note" },
  { width: 120, height: 80 },
);
engine.query.subscribe(PlacementController<Payload>, (current) => {
  const snapshot: PlacementSnapshot<Payload> | undefined = current[0]?.snapshot;
  void snapshot;
});

// Application data remains application-owned and mutable through explicit references.
if (placement?.snapshot.payload)
  placement.snapshot.payload.label = "Edited note";
node.worldTransform = { x: 10, y: 20 };
connector.callbacks.onConnect = (event) => {
  event.line.setPayload({ label: "connected" });
};

// @ts-expect-error Runtime lookup identifiers are strings.
engine.query.get(NodeState, 123);
// @ts-expect-error Runtime identities cannot be reassigned after construction.
object.id = "replacement";
// @ts-expect-error Query collections cannot be structurally modified.
nodes.push(node);
// @ts-expect-error A discovered placement retains its declared payload contract.
placement?.begin({ label: 123, nodeType: "note" }, { width: 120, height: 80 });

// @ts-expect-error Authored position is captured engine-owned data.
node.authoredGeometrySnapshot.position.x = 100;
// @ts-expect-error Authored dimensions are captured engine-owned data.
node.authoredGeometrySnapshot.size.width = 100;
// @ts-expect-error Cached connector geometry is captured engine-owned data.
connector.geometrySnapshot.center.x = 100;
// @ts-expect-error Line anchor coordinates are captured engine-owned data.
line.geometrySnapshot.start.x = 100;
if (line.geometrySnapshot.start.normal) {
  // @ts-expect-error Anchor normals are nested captured engine-owned data.
  line.geometrySnapshot.start.normal.x = 100;
}
// @ts-expect-error Line displacement is captured engine-owned data.
line.geometrySnapshot.delta.x = 100;
if (placement?.snapshot.position) {
  // @ts-expect-error Placement positions cannot mutate the captured snapshot.
  placement.snapshot.position.x = 100;
}
if (placement?.snapshot.size) {
  // @ts-expect-error Placement size cannot mutate the captured snapshot.
  placement.snapshot.size.width = 100;
}
if (camera.viewSnapshot) {
  // @ts-expect-error Camera viewport data is a captured value.
  camera.viewSnapshot.viewport.width = 100;
  // @ts-expect-error Camera world bounds are a captured value.
  camera.viewSnapshot.worldRect.x = 100;
}

const graph = engine.query.get(GraphController);
if (graph) {
  const scopedNodes: readonly NodeState[] = graph.query.all(NodeState);
  const scopedLine: LineState | null = graph.query.get(LineState, runtimeId);
  const geometry = graph.captureGeometry();
  // @ts-expect-error Geometry checkpoints own readonly node collections.
  geometry.nodes.push({ nodeId: "node", geometry: { x: 0, y: 0 } });
  // @ts-expect-error Captured positions cannot mutate the checkpoint.
  geometry.nodes[0].geometry.x = 100;
  // @ts-expect-error Saved anchor positions cannot mutate the checkpoint.
  geometry.lines[0].start.x = 100;
  graph.commit(() => graph.restoreGeometry(geometry));
  void [scopedNodes, scopedLine];
}
const graphCamera = engine.query.get(GraphCameraController);
if (graphCamera) {
  // @ts-expect-error Camera availability is a captured readonly semantic snapshot.
  graphCamera.snapshot.ready = true;
}

void [
  optionalNode,
  optionalCamera,
  objects,
  customValue,
  typedPlacement,
  typedPlacements,
];

// Connection updates retain discriminated application data while widening endpoints.
import { applyLineConnect } from "@snap-engine/snapline";
type ApplicationLine =
  | {
      id: string;
      kind: "text";
      title: string;
      fromConnectorId: "out";
      toConnectorId: "old";
    }
  | {
      id: string;
      kind: "image";
      url: string;
      fromConnectorId: "out";
      toConnectorId: "old";
    };
declare const applicationLines: readonly ApplicationLine[];
const connectedApplicationLines = applyLineConnect(applicationLines, {
  lineId: "edited",
  nextEndpoints: { fromConnectorId: "new-source", toConnectorId: "new-target" },
  displacedLines: [],
});
for (const record of connectedApplicationLines) {
  if (record.kind === "text") {
    const title: string = record.title;
  } else {
    const url: string = record.url;
  }
  const target: string = record.toConnectorId;
}
