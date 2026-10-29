import type { Engine } from "@snap-engine/core";
import { CollisionEngine } from "@snap-engine/core/collision";
import {
  ConnectorState,
  NodeState,
  GraphController,
  LineState,
  type ConnectorSurfaceStrategy,
  type LineConnectEvent,
  type LineInsertEvent,
  type LineRemoveEvent,
  type LineRecord,
  type NodeGraphCallbacks,
  type ReconciliationError,
} from "@snap-engine/snapline";
import { testEnvironment } from "../../_support/engine";

/** Creates an explicit root and models the application's mounted line declarations. */
export function createGraphHarness(existingEngine?: Engine) {
  const environment = testEnvironment();
  const engine = existingEngine ?? environment.createEngine();
  engine.collisionEngine ??= new CollisionEngine();
  const inserts: LineInsertEvent[] = [];
  const connections: LineConnectEvent[] = [];
  const removals: LineRemoveEvent[] = [];
  const diagnosticsLog: (readonly ReconciliationError[])[] = [];
  const declarations = new Map<
    string,
    ReturnType<GraphController["declareLine"]>
  >();
  let lineSequence = 0;
  let commits = 0;
  const records = new Map<string, LineRecord>();
  const callbacks: NodeGraphCallbacks = {
    createLineId: () => `gesture-${++lineSequence}`,
    onLineInsert(event) {
      inserts.push(event);
      declare({
        id: event.lineId,
        fromConnectorId: event.fromConnectorId,
        toConnectorId: null,
      });
    },
    onLineConnect(event) {
      connections.push(event);
      for (const displaced of event.displacedLines) remove(displaced.id);
      const current = records.get(event.lineId);
      if (!current)
        throw new Error(
          "The application must mount an inserted line before connecting it.",
        );
      declare({ ...current, ...event.nextEndpoints });
    },
    onLineRemove(event) {
      removals.push(event);
      for (const line of event.lines) remove(line.id);
    },
    onDiagnosticsChanged: (diagnostics) => diagnosticsLog.push(diagnostics),
  };
  const graph = new GraphController(engine, null, {
    adapter: {
      commit(change) {
        commits++;
        change();
      },
    },
    callbacks,
  });
  graph.hydrate();

  /** Models the application mounting a Line or updating its declaration. */
  function declare(record: LineRecord) {
    const binding = declarations.get(record.id);
    records.set(record.id, record);
    graph.commit(() => {
      if (binding) binding.update(record);
      else declarations.set(record.id, graph.declareLine(record));
    });
    return declarations.get(record.id)!;
  }

  /** Models the application unmounting a Line component. */
  function remove(id: string) {
    declarations.get(id)?.destroy();
    declarations.delete(id);
    records.delete(id);
  }

  return {
    engine,
    global: environment.global,
    graph,
    callbacks: graph.callbacks,
    declarations,
    records,
    inserts,
    connections,
    removals,
    diagnosticsLog,
    declare,
    remove,
    get commits() {
      return commits;
    },
  };
}

/** Returns the unique explicit graph used by an individual test fixture. */
export function graphFor(engine: Engine): GraphController {
  const graph = engine.query.get(GraphController);
  if (!graph)
    throw new Error(
      "The test must construct and activate an explicit graph root.",
    );
  return graph;
}

/** Creates a sibling Engine with its own explicit graph root. */
export function createSiblingEngine(
  global: ReturnType<typeof testEnvironment>["global"],
) {
  const harness = createGraphHarness();
  if (harness.global !== global)
    throw new Error("Sibling engines must share the test environment.");
  return harness.engine;
}

/** Replaces platform observers for tests that supply controlled DOM measurements. */
export function installObserverStubs(): () => void {
  const resizeDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    "ResizeObserver",
  );
  const mutationDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    "MutationObserver",
  );
  class ObserverStub {
    observe() {}
    disconnect() {}
  }
  Object.defineProperty(globalThis, "ResizeObserver", {
    configurable: true,
    value: ObserverStub,
  });
  Object.defineProperty(globalThis, "MutationObserver", {
    configurable: true,
    value: ObserverStub,
  });
  return () => {
    if (resizeDescriptor)
      Object.defineProperty(globalThis, "ResizeObserver", resizeDescriptor);
    else Reflect.deleteProperty(globalThis, "ResizeObserver");
    if (mutationDescriptor)
      Object.defineProperty(globalThis, "MutationObserver", mutationDescriptor);
    else Reflect.deleteProperty(globalThis, "MutationObserver");
  };
}

/** Supplies the equivalent of a measured pointer position in every coordinate space. */
export function eventPositionAt(x: number, y: number) {
  const point = { x, y };
  return { x, y, camera: point, screen: point };
}

/** Restricts target admission to the fixture's left-hand drop region. */
export const nearTargetStrategy: ConnectorSurfaceStrategy = {
  targetHitTest: ({ position }) =>
    position.x < 500
      ? { anchor: { x: position.x, y: position.y }, distance: 0 }
      : null,
};

/** Arms a source using the ordinary pointer-down handler. */
export function armGesture(connector: ConnectorState, pointerId = 7): void {
  connector.handlePointerDown({
    position: eventPositionAt(0, 0),
    event: { button: 0, pointerId },
  } as never);
}

/** Crosses the drag threshold without dropping the resulting incomplete line. */
export function startGestureDrag(owner: ConnectorState, pointerId = 7): void {
  owner.event.input.dragStart?.({
    start: eventPositionAt(0, 0),
    pointerId,
    event: { button: 0, pointerId },
  } as never);
}

/** Drops a gesture through the ordinary terminal handler. */
export function endGestureDrag(
  owner: ConnectorState,
  dropX: number,
  pointerId = 7,
  canceled = false,
): void {
  owner.event.input.dragEnd?.({
    end: eventPositionAt(dropX, 10),
    pointerId,
    canceled,
    event: { button: 0, pointerId },
  } as never);
}

/** Drives one connection gesture through its threshold and terminal handlers. */
export function driveGestureDrop(
  owner: ConnectorState,
  dropX: number,
  pointerId = 7,
): void {
  startGestureDrag(owner, pointerId);
  endGestureDrag(owner, dropX, pointerId);
}

/** Mounts a source and target with stable IDs inside a supplied graph scope. */
export function mountConnectedPair(engine: Engine, graph = graphFor(engine)) {
  const sourceNode = new NodeState(engine, graph, {
    initialGeometry: { x: 0, y: 0 },
    id: "n-src",
  });
  sourceNode.hydrate();
  const targetNode = new NodeState(engine, graph, {
    initialGeometry: { x: 0, y: 0 },
    id: "n-tgt",
  });
  targetNode.hydrate();
  const source = new ConnectorState(engine, sourceNode, {
    id: "out-1",
    name: "out",
    rules: { maxIncoming: 0 },
  });
  source.hydrate();
  const target = new ConnectorState(engine, targetNode, {
    id: "in-1",
    name: "in",
    rules: { maxOutgoing: 0 },
    colliderRadius: 500,
    surfaceStrategies: [nearTargetStrategy],
  });
  target.hydrate();
  return { sourceNode, targetNode, source, target };
}

/** Reads committed connection membership through the public typed inventory. */
export function findConnectedLine(
  engine: Engine,
  lineId: string,
): LineState | null {
  return (
    engine.query
      .all(LineState)
      .find((line) => line.lineId === lineId && line.phase === "connected") ??
    null
  );
}
