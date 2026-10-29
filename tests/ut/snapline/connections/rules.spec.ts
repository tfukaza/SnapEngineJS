import { useEngineEnvironment } from "../../_support/engine";
import { expect, test } from "bun:test";
import { CircleCollider, CollisionEngine } from "@snap-engine/core/collision";
import {
  ConnectorState,
  LineState,
  NodeState,
  PlacementController,
  type ConnectorSurfaceStrategy,
} from "@snap-engine/snapline";

import {
  graphFor,
  armGesture,
  findConnectedLine,
  createGraphHarness,
  installObserverStubs,
  startGestureDrag,
} from "../_support/graph";

useEngineEnvironment();

test("line geometry writers are imperative, replaceable, and separate from state", () => {
  const { engine } = createGraphHarness();
  const sourceNode = new NodeState(engine, graphFor(engine), {
    initialGeometry: { x: 0, y: 0 },
    id: `node-${engine.createId()}`,
  });
  sourceNode.hydrate();
  const source = new ConnectorState(engine, sourceNode, {
    id: `port-${engine.createId()}`,
    name: "source",
    rules: { maxIncoming: 0 },
  });
  source.hydrate();
  sourceNode.addConnectorObject(source);
  const line = new LineState(engine, source, {
    id: `line-${engine.createId()}`,
  });
  line.hydrate();
  const firstWrites: number[] = [];
  const secondWrites: number[] = [];
  const states: string[] = [];

  const unbindFirst = line.bindGeometryWriter((geometry) => {
    firstWrites.push(geometry.delta.x);
  });
  const unbindSecond = line.bindGeometryWriter((geometry) => {
    secondWrites.push(geometry.delta.x);
  });
  const unsubscribeState = line.subscribeSnapshot((state) => {
    states.push(state.phase);
  });

  // A stale framework cleanup must not detach the newer renderer.
  unbindFirst();
  line.setLineStartAnchor({ x: 10, y: 20 });
  line.setLineEndAnchor({ x: 35, y: 45 });
  expect(firstWrites).toEqual([0]);
  expect(secondWrites).toEqual([0]);
  expect(states).toEqual(["source-start"]);

  line.writeTransform();
  expect(secondWrites).toEqual([0, 25]);
  expect(states).toEqual(["source-start"]);

  line.setPhase("preview-free");
  expect(states).toEqual(["source-start", "preview-free"]);
  expect(secondWrites).toEqual([0, 25]);

  unbindSecond();
  unsubscribeState();
  line.destroy(false);
  source.destroy();
  sourceNode.destroy();
});

test("placement geometry writes do not require framework state updates", () => {
  const { engine } = createGraphHarness();
  const controller = new PlacementController<{ id: string }>(graphFor(engine), {
    screenToWorld: ({ x, y }) => ({ x: x + 10, y: y + 20 }),
  });
  const firstWrites: Array<{ visible: boolean; x: number | null }> = [];
  const secondWrites: Array<{ visible: boolean; x: number | null }> = [];
  const states: boolean[] = [];

  const unbindFirst = controller.bindGeometryWriter((geometry) => {
    firstWrites.push({
      visible: geometry.visible,
      x: geometry.position?.x ?? null,
    });
  });
  const unbindSecond = controller.bindGeometryWriter((geometry) => {
    secondWrites.push({
      visible: geometry.visible,
      x: geometry.position?.x ?? null,
    });
  });
  const unsubscribeState = controller.subscribeSnapshot((snapshot) => {
    states.push(snapshot.active);
  });

  unbindFirst();
  controller.begin({ id: "new-node" }, { width: 20, height: 10 });
  controller.update({ x: 50, y: 40 });

  expect(firstWrites).toEqual([{ visible: false, x: null }]);
  expect(secondWrites).toEqual([
    { visible: false, x: null },
    { visible: false, x: null },
    { visible: true, x: 50 },
  ]);
  expect(states).toEqual([false, true, true]);

  unbindSecond();
  unsubscribeState();
});

test("framework cleanup detaches elements without removing owned DOM", () => {
  const restoreObservers = installObserverStubs();
  const { engine } = createGraphHarness();
  const node = new NodeState(engine, graphFor(engine), {
    initialGeometry: { x: 0, y: 0 },
    id: `node-${engine.createId()}`,
  });
  node.hydrate();
  let firstRemovals = 0;
  let secondRemovals = 0;
  const firstElement = {
    remove: () => {
      firstRemovals++;
    },
  } as unknown as HTMLElement;
  const secondElement = {
    remove: () => {
      secondRemovals++;
    },
  } as unknown as HTMLElement;

  try {
    node.element = firstElement;
    node.hydrate();
    node.element = secondElement;
    node.hydrate();

    expect(node.detachElement(firstElement)).toBe(false);
    expect(node.element).toBe(secondElement);

    node.destroy(false);
    expect(node.element).toBeNull();
    expect(firstRemovals).toBe(0);
    expect(secondRemovals).toBe(0);
  } finally {
    restoreObservers();
  }
});

test("destroying an older same-name connector preserves its replacement", () => {
  const { engine } = createGraphHarness();
  const node = new NodeState(engine, graphFor(engine), {
    initialGeometry: { x: 0, y: 0 },
    id: `node-${engine.createId()}`,
  });
  node.hydrate();
  const first = new ConnectorState(engine, node, {
    id: `port-${engine.createId()}`,
    name: "shared",
  });
  first.hydrate();
  const replacement = new ConnectorState(engine, node, {
    id: `port-${engine.createId()}`,
    name: "shared",
  });
  replacement.hydrate();

  node.addConnectorObject(first);
  expect(node.getConnector("shared")).toBe(first);

  node.addConnectorObject(replacement);
  expect(node.getConnector("shared")).toBe(replacement);

  first.destroy(false);
  expect(node.getConnector("shared")).toBe(replacement);

  replacement.destroy(false);
  node.destroy(false);
});

test("connector config updates stay live without replacing topology", () => {
  const { engine, graph, declare } = createGraphHarness();
  const sourceNode = new NodeState(engine, graphFor(engine), {
    initialGeometry: { x: 0, y: 0 },
    id: `node-${engine.createId()}`,
  });
  sourceNode.hydrate();
  const targetNode = new NodeState(engine, graphFor(engine), {
    initialGeometry: { x: 0, y: 0 },
    id: `node-${engine.createId()}`,
  });
  targetNode.hydrate();
  const source = new ConnectorState(engine, sourceNode, {
    id: "cfg-out",
    name: "source",
    rules: { maxIncoming: 0 },
  });
  source.hydrate();
  const target = new ConnectorState(engine, targetNode, {
    id: "cfg-in",
    name: "target",
    rules: { maxOutgoing: 0, maxIncoming: "unlimited" },
  });
  target.hydrate();
  sourceNode.addConnectorObject(source);
  targetNode.addConnectorObject(target);

  graph.commit(() => {
    for (const record of {
      lines: [
        { id: "cfg-line", fromConnectorId: "cfg-out", toConnectorId: "cfg-in" },
      ],
    }.lines)
      declare(record);
  });

  const existingLine = findConnectedLine(engine, "cfg-line")!;
  expect(source.outgoingLines).toEqual([existingLine]);

  const strategy: ConnectorSurfaceStrategy = {
    targetHitTest: ({ position }) => ({
      anchor: position,
      distance: 0,
    }),
  };
  const isValidConnection = () => true;
  const callbacks = {
    onDragStart: () => {},
  };
  const metadata = { domainId: "updated-source" };

  source.updateConfig({
    callbacks,
    rules: {
      maxOutgoing: "unlimited",
      maxIncoming: 4,
      reconnect: false,
      allowParallel: true,
      onFull: "replace-oldest",
      isValidConnection,
    },
    colliderRadius: 42,
    edgePan: false,
    metadata,
    surfaceStrategies: [strategy],
  });

  expect(source.outgoingLines).toEqual([existingLine]);
  expect(existingLine.target).toBe(target);
  expect(source.callbacks).toBe(callbacks);
  expect(source.metadata).toBe(metadata);
  expect(source.rules).toEqual({
    maxOutgoing: Infinity,
    maxIncoming: 4,
    reconnect: false,
    allowParallel: true,
    onFull: "replace-oldest",
    isValidConnection,
  });
  expect(source.isSource).toBe(true);
  expect(source.isTarget).toBe(true);
  expect(source.config.edgePan).toBe(false);
  expect(source.colliders[0]).toBeInstanceOf(CircleCollider);
  expect((source.colliders[0] as CircleCollider).radius).toBe(42);

  source.updateConfig({
    callbacks: undefined,
    rules: { maxOutgoing: 0, maxIncoming: 2 },
    colliderRadius: undefined,
    edgePan: true,
    metadata: undefined,
    surfaceStrategies: [],
  });

  expect(source.outgoingLines).toEqual([existingLine]);
  expect(source.callbacks).toEqual({});
  expect(source.metadata).toEqual({});
  expect(source.rules).toEqual({
    maxOutgoing: 0,
    maxIncoming: 2,
    reconnect: true,
    allowParallel: false,
    onFull: "reject",
    isValidConnection: null,
  });
  expect(source.isSource).toBe(false);
  expect(source.isTarget).toBe(true);
  expect((source.colliders[0] as CircleCollider).radius).toBe(30);

  source.destroy();
  target.destroy();
  sourceNode.destroy();
  targetNode.destroy();
});

test("visible port binding can toggle while preserving connector lines", () => {
  const restoreObservers = installObserverStubs();
  const { engine, graph, declare } = createGraphHarness();
  const sourceNode = new NodeState(engine, graphFor(engine), {
    initialGeometry: { x: 0, y: 0 },
    id: `node-${engine.createId()}`,
  });
  sourceNode.hydrate();
  const targetNode = new NodeState(engine, graphFor(engine), {
    initialGeometry: { x: 0, y: 0 },
    id: `node-${engine.createId()}`,
  });
  targetNode.hydrate();
  const source = new ConnectorState(engine, sourceNode, {
    id: "bind-out",
    name: "source",
    rules: { maxIncoming: 0 },
  });
  source.hydrate();
  const target = new ConnectorState(engine, targetNode, {
    id: "bind-in",
    name: "target",
    rules: { maxOutgoing: 0 },
  });
  target.hydrate();
  sourceNode.addConnectorObject(source);
  targetNode.addConnectorObject(target);
  graph.commit(() => {
    for (const record of {
      lines: [
        {
          id: "bind-line",
          fromConnectorId: "bind-out",
          toConnectorId: "bind-in",
        },
      ],
    }.lines)
      declare(record);
  });

  const line = source.outgoingLines[0];
  expect(line.target).toBe(target);
  const firstElement = document.createElement("div");
  const secondElement = document.createElement("div");

  try {
    source.bindElement(firstElement);
    source.hydrate();
    expect(source.element).toBe(firstElement);

    source.bindElement(null);
    source.hydrate();
    expect(source.element).toBeNull();
    expect(source.outgoingLines).toEqual([line]);
    expect(line.target).toBe(target);

    source.bindElement(secondElement);
    source.hydrate();
    expect(source.element).toBe(secondElement);
    expect(source.outgoingLines).toEqual([line]);
    expect(line.target).toBe(target);
  } finally {
    source.bindElement(null);
    source.hydrate();
    source.destroy();
    target.destroy();
    sourceNode.destroy();
    targetNode.destroy();
    restoreObservers();
  }
});

test("target discovery is narrowed by the collision point query", () => {
  const { engine } = createGraphHarness();
  engine.collisionEngine = new CollisionEngine();
  const sourceNode = new NodeState(engine, graphFor(engine), {
    initialGeometry: { x: 0, y: 0 },
    id: `node-${engine.createId()}`,
  });
  sourceNode.hydrate();
  const targetNode = new NodeState(engine, graphFor(engine), {
    initialGeometry: { x: 0, y: 0 },
    id: `node-${engine.createId()}`,
  });
  targetNode.hydrate();
  const source = new ConnectorState(engine, sourceNode, {
    id: `port-${engine.createId()}`,
    name: "source",
    rules: { maxIncoming: 0 },
  });
  source.hydrate();
  const target = new ConnectorState(engine, targetNode, {
    id: `port-${engine.createId()}`,
    name: "target",
    rules: { maxOutgoing: 0 },
    surfaceStrategies: [
      {
        targetHitTest: ({ position }) => ({
          anchor: position,
          distance: 0,
        }),
      },
    ],
  });
  target.hydrate();
  sourceNode.addConnectorObject(source);
  targetNode.addConnectorObject(target);
  target.localTransform = { x: 100, y: 0 };

  expect(source.findCandidateAtPoint({ x: 100, y: 0 })?.connector).toBe(target);
  expect(source.findCandidateAtPoint({ x: 200, y: 0 })).toBeNull();
  source.destroy();
  target.destroy();
  sourceNode.destroy();
  targetNode.destroy();
});

test("targetHitTest replaces the ordinary center fallback", () => {
  const restoreObservers = installObserverStubs();
  const { engine } = createGraphHarness();
  const sourceNode = new NodeState(engine, graphFor(engine), {
    initialGeometry: { x: 0, y: 0 },
    id: `node-${engine.createId()}`,
  });
  sourceNode.hydrate();
  const targetNode = new NodeState(engine, graphFor(engine), {
    initialGeometry: { x: 0, y: 0 },
    id: `node-${engine.createId()}`,
  });
  targetNode.hydrate();
  const source = new ConnectorState(engine, sourceNode, {
    id: `port-${engine.createId()}`,
    name: "source",
    rules: { maxIncoming: 0 },
  });
  source.hydrate();
  const target = new ConnectorState(engine, targetNode, {
    id: `port-${engine.createId()}`,
    name: "target",
    rules: { maxOutgoing: 0 },
    surfaceStrategies: [{ targetHitTest: () => null }],
  });
  target.hydrate();
  sourceNode.addConnectorObject(source);
  targetNode.addConnectorObject(target);

  try {
    target.bindElement({ remove() {} } as unknown as HTMLElement);
    expect(source.findCandidateAtPoint({ x: 0, y: 0 })).toBeNull();
  } finally {
    target.bindElement(null);
    source.destroy();
    target.destroy();
    sourceNode.destroy();
    targetNode.destroy();
    restoreObservers();
  }
});

test("a pre-threshold reconnect release disarms the delegated source", () => {
  const { engine, graph, declare } = createGraphHarness();
  const sourceNode = new NodeState(engine, graphFor(engine), {
    initialGeometry: { x: 0, y: 0 },
    id: `node-${engine.createId()}`,
  });
  sourceNode.hydrate();
  const targetNode = new NodeState(engine, graphFor(engine), {
    initialGeometry: { x: 0, y: 0 },
    id: `node-${engine.createId()}`,
  });
  targetNode.hydrate();
  const source = new ConnectorState(engine, sourceNode, {
    id: "reconnect-source",
    name: "source",
    rules: { maxIncoming: 0 },
  });
  source.hydrate();
  const target = new ConnectorState(engine, targetNode, {
    id: "reconnect-target",
    name: "target",
    rules: { maxOutgoing: 0 },
  });
  target.hydrate();
  sourceNode.addConnectorObject(source);
  targetNode.addConnectorObject(target);
  graph.commit(() => {
    for (const record of {
      lines: [
        {
          id: "existing",
          fromConnectorId: source.connectorId,
          toConnectorId: target.connectorId,
        },
      ],
    }.lines)
      declare(record);
  });

  const clickEvent = { button: 0, buttons: 0, pointerId: 4 } as PointerEvent;
  target.armSurfaceGesture(
    {
      event: clickEvent,
      position: {
        x: 0,
        y: 0,
        camera: { x: 0, y: 0 },
        screen: { x: 0, y: 0 },
      },
    } as any,
    null,
  );
  (target as any).event.input.pointerUp({
    event: clickEvent,
    cancelled: false,
  });

  armGesture(source, 5);
  startGestureDrag(source, 5);
  expect(source.outgoingLines).toHaveLength(2);

  source.destroy();
  target.destroy();
  sourceNode.destroy();
  targetNode.destroy();
});
