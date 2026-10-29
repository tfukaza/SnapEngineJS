import { useEngineEnvironment } from "../../_support/engine";
import { expect, test } from "bun:test";
import { ConnectorState, LineState, NodeState } from "@snap-engine/snapline";
import { drainFrames } from "../../_support/engine";

import {
  graphFor,
  createGraphHarness,
  installObserverStubs,
} from "../_support/graph";

useEngineEnvironment();

function mountPair() {
  const { engine, global } = createGraphHarness();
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
    id: "obs-out",
    name: "source",
    rules: { maxIncoming: 0 },
  });
  source.hydrate();
  const target = new ConnectorState(engine, targetNode, {
    id: "obs-in",
    name: "target",
    rules: { maxOutgoing: 0 },
  });
  target.hydrate();
  sourceNode.addConnectorObject(source);
  targetNode.addConnectorObject(target);
  return { engine, global, sourceNode, targetNode, source, target };
}

test("line geometry observers are multicast, and unsubscribing detaches only that one", () => {
  const { source } = mountPair();
  const line = new LineState(source.engine, source, {
    id: `line-${source.engine.createId()}`,
  });
  line.hydrate();
  const first: number[] = [];
  const second: number[] = [];

  const stopFirst = line.subscribeGeometryUpdateRequests(() => first.push(1));
  line.subscribeGeometryUpdateRequests(() => second.push(1));

  // No priming call: subscribing invalidates nothing.
  expect(first).toEqual([]);
  expect(second).toEqual([]);

  line.scheduleGeometryUpdate();
  expect(first).toEqual([1]);
  expect(second).toEqual([1]);

  stopFirst();
  line.scheduleGeometryUpdate();
  expect(first).toEqual([1]);
  expect(second).toEqual([1, 1]);

  line.destroy(false);
});

test("geometry observers can schedule consumer work before the same frame's paint", async () => {
  const { global, source } = mountPair();
  const line = new LineState(source.engine, source, {
    id: `line-${source.engine.createId()}`,
  });
  line.hydrate();
  const order: string[] = [];
  line.bindGeometryWriter(() => order.push("paint"));
  order.length = 0;

  line.subscribeGeometryUpdateRequests(() => {
    order.push("notify");
    line.schedule(
      () => {
        order.push("consumer");
      },
      { stage: "WRITE_1" },
    );
  });
  line.scheduleGeometryUpdate();
  expect(order).toEqual(["notify"]);
  await drainFrames(global);
  expect(order).toEqual(["notify", "consumer", "paint"]);
  line.destroy(false);
});

for (const kind of ["line", "node"] as const) {
  test(`a throwing ${kind} geometry observer retires its engine before later observers run`, () => {
    const { source, sourceNode, engine } = mountPair();
    const line = new LineState(engine, source, {
      id: `line-${engine.createId()}`,
    });
    line.hydrate();
    const survived: number[] = [];
    const painted: number[] = [];
    const errors: unknown[] = [];
    const previousReporter = Object.getOwnPropertyDescriptor(
      globalThis,
      "reportError",
    );
    Object.defineProperty(globalThis, "reportError", {
      configurable: true,
      value: (error: unknown) => errors.push(error),
    });
    const error = new Error("observer blew up");
    try {
      const observed = kind === "line" ? line : sourceNode;
      observed.subscribeGeometryUpdateRequests(() => {
        throw error;
      });
      observed.subscribeGeometryUpdateRequests(() => {
        survived.push(1);
      });
      line.bindGeometryWriter(() => {
        painted.push(1);
      });
      if (kind === "line") line.updateGeometryNow();
      else sourceNode.scheduleTransformAndLines();
      expect(engine.failure).toEqual({ error, source: "snapline.geometry" });
      expect(survived).toEqual([]);
      expect(errors).toEqual([error]);
      expect(painted).toEqual([1]);
      expect(engine.hydrated).toBe(false);
    } finally {
      if (previousReporter)
        Object.defineProperty(globalThis, "reportError", previousReporter);
      else Reflect.deleteProperty(globalThis, "reportError");
    }
  });
}

test("a node drag signals every node in the transform tree, not just the dragged one", () => {
  const restoreObservers = installObserverStubs();
  try {
    const { engine } = createGraphHarness();
    const parent = new NodeState(engine, graphFor(engine), {
      initialGeometry: { x: 0, y: 0 },
      id: `node-${engine.createId()}`,
    });
    parent.hydrate();
    const carried = new NodeState(engine, graphFor(engine), {
      initialGeometry: { x: 0, y: 0 },
      id: `node-${engine.createId()}`,
    });
    carried.hydrate();
    // Group carry and multi-select both move peers through the transform tree,
    // which is exactly what NodeCallbacks.onDrag fails to report.
    carried.attachTransformToGroup(parent);

    const parentHits: number[] = [];
    const carriedHits: number[] = [];
    parent.subscribeGeometryUpdateRequests(() => parentHits.push(1));
    carried.subscribeGeometryUpdateRequests(() => carriedHits.push(1));

    parent.scheduleTransformAndLines();

    expect(parentHits).toEqual([1]);
    expect(carriedHits).toEqual([1]);

    carried.destroy(false);
    parent.destroy(false);
  } finally {
    restoreObservers();
  }
});

test("a resize signals the node, and its snapshot reports authored size", () => {
  const restoreObservers = installObserverStubs();
  try {
    const { engine } = createGraphHarness();
    const node = new NodeState(engine, graphFor(engine), {
      initialGeometry: { x: 0, y: 0 },
      id: `node-${engine.createId()}`,
      minWidth: 40,
      minHeight: 20,
    });
    node.hydrate();
    const seen: Array<{ width: number; height: number }> = [];

    node.worldTransform = { x: 7, y: 11 };
    node.subscribeGeometryUpdateRequests((source) => {
      const geometry = source.authoredGeometrySnapshot;
      seen.push({ width: geometry.size.width, height: geometry.size.height });
    });

    node.setSize(120, 80);
    node.setSize(10, 5); // below the clamp

    // Authored size, read in the same tick it was authored — never the
    // previously rendered hitBox, which a READ_1 remeasure can overwrite
    // between authoring and paint.
    expect(seen).toEqual([
      { width: 120, height: 80 },
      { width: 40, height: 20 },
    ]);
    expect(node.authoredGeometrySnapshot).toEqual({
      position: { x: 7, y: 11 },
      size: { width: 40, height: 20 },
    });

    node.destroy(false);
  } finally {
    restoreObservers();
  }
});
