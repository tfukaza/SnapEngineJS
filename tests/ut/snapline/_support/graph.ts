import {
  ConnectorMirror,
  NodeMirror,
  attachControlledGraph,
  type ConnectorSurfaceStrategy,
  type ControlledGraphHandle,
  type LineChangeRequest,
  type LineRecord,
  type ReconciliationError,
} from "@snap-engine/snapline";

import { CollisionEngine } from "@snap-engine/core/collision";
import { testEnvironment } from "../../_support/engine";

// Every graph uses the real engine registry and collision broad phase.
export function createEngineHarness() {
  const environment = testEnvironment();
  const engine = environment.createEngine();
  engine.collisionEngine = new CollisionEngine();
  return { engine, global: environment.global };
}

export function createSiblingEngine(
  global: ReturnType<typeof createEngineHarness>["global"],
) {
  const harness = createEngineHarness();
  if (harness.global !== global)
    throw new Error("Sibling engines must share the test environment");
  return harness.engine;
}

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
    if (resizeDescriptor) {
      Object.defineProperty(globalThis, "ResizeObserver", resizeDescriptor);
    } else {
      delete (globalThis as Record<string, unknown>).ResizeObserver;
    }
    if (mutationDescriptor) {
      Object.defineProperty(globalThis, "MutationObserver", mutationDescriptor);
    } else {
      delete (globalThis as Record<string, unknown>).MutationObserver;
    }
  };
}

/**
 * Engine + attached controlled-graph bridge with request/diagnostic logs.
 *
 * Stands in for an application document: the handler must now return the next
 * line list synchronously, so the harness tracks one. The default answer is
 * rejection — return the document unchanged — and `respondWith` installs an
 * accept/normalize policy. Pushes through the returned handle update the
 * tracked document too, so a later gesture rejects against what the test
 * actually loaded rather than against an empty list.
 */
export function createControlledHarness() {
  const { engine, global } = createEngineHarness();
  const requests: LineChangeRequest[] = [];
  const diagnosticsLog: (readonly ReconciliationError[])[] = [];
  let doc: readonly LineRecord[] = [];
  let respond:
    | ((
        request: LineChangeRequest,
        current: readonly LineRecord[],
      ) => readonly LineRecord[])
    | null = null;

  const bridge = attachControlledGraph(engine, {
    onLineChangeRequest: (request) => {
      requests.push(request);
      if (respond) doc = respond(request, doc);
      return doc;
    },
    onDiagnosticsChanged: (diagnostics) => diagnosticsLog.push(diagnostics),
  });

  const handle: ControlledGraphHandle = {
    ...bridge,
    setCanonicalGraph: (snapshot) => {
      doc = snapshot.lines;
      bridge.setCanonicalGraph(snapshot);
    },
  };

  return {
    engine,
    global,
    handle,
    requests,
    diagnosticsLog,
    respondWith: (
      fn: (
        request: LineChangeRequest,
        current: readonly LineRecord[],
      ) => readonly LineRecord[],
    ) => {
      respond = fn;
    },
  };
}

export function eventPositionAt(x: number, y: number) {
  const point = { x, y };
  return { x, y, camera: point, screen: point };
}

/** targetHitTest accepting drops left of x=500 (far drops miss). */
export const nearTargetStrategy: ConnectorSurfaceStrategy = {
  targetHitTest: ({ position }) =>
    position.x < 500
      ? { anchor: { x: position.x, y: position.y }, distance: 0 }
      : null,
};

/** Arm a connection gesture on `connector` (pointer down at origin). */
export function armGesture(connector: ConnectorMirror, pointerId = 7): void {
  const event = { button: 0, pointerId } as any;
  connector.onCursorDown({ position: eventPositionAt(0, 0), event } as any);
}

/** Drive dragStart + dragEnd on the gesture owner, dropping at `dropX`. */
/** Cross the drag threshold without dropping, so the preview line exists. */
export function startGestureDrag(owner: ConnectorMirror, pointerId = 7): void {
  const event = { button: 0, pointerId } as any;
  (owner as any).event.input.dragStart({
    start: eventPositionAt(0, 0),
    pointerId,
    event,
  });
}

export function driveGestureDrop(
  owner: ConnectorMirror,
  dropX: number,
  pointerId = 7,
): void {
  const event = { button: 0, pointerId } as any;
  (owner as any).event.input.dragStart({
    start: eventPositionAt(0, 0),
    pointerId,
    event,
  });
  (owner as any).event.input.dragEnd({
    end: eventPositionAt(dropX, 10),
    pointerId,
    event,
  });
}

/** Source/target pair with stable ids for controlled-graph tests. */
export function mountConnectedPair(engine: any) {
  const sourceNode = new NodeMirror(engine, null, { id: "n-src" });
  sourceNode.hydrate();
  const targetNode = new NodeMirror(engine, null, { id: "n-tgt" });
  targetNode.hydrate();
  const source = new ConnectorMirror(engine, sourceNode, {
    id: "out-1",
    name: "out",
    rules: { maxIncoming: 0 },
  });
  source.hydrate();
  const target = new ConnectorMirror(engine, targetNode, {
    id: "in-1",
    name: "in",
    rules: { maxOutgoing: 0 },
    // The policy fixture covers x < 500; include that region in the real broad phase.
    colliderRadius: 500,
    surfaceStrategies: [nearTargetStrategy],
  });
  target.hydrate();
  return { sourceNode, targetNode, source, target };
}
