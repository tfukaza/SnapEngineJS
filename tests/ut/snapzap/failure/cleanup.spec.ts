import { expect, test } from "bun:test";
import { BaseObject } from "@snap-engine/core";
import { CameraControl } from "@snap-engine/snapzap";
import { Container, Item } from "@snap-engine/snapsort";
import {
  GraphController,
  NodeState,
  GroupState,
  ConnectorState,
  LineState,
  ResizeRegionState,
} from "@snap-engine/snapline";
import { createEngineEnvironment } from "../../_support/engine";

test("retained asset references can be disposed again after their Engine has been pruned", async () => {
  const environment = createEngineEnvironment();
  const previousReporter = Object.getOwnPropertyDescriptor(
    globalThis,
    "reportError",
  );
  const reported: unknown[] = [];
  Object.defineProperty(globalThis, "reportError", {
    configurable: true,
    value: (error: unknown) => reported.push(error),
  });
  try {
    const engine = environment.createEngine();
    const camera = new CameraControl(engine);
    camera.assignDom(environment.document.createElement("div"));
    camera.hydrate();
    const list = new Container(engine, null, { itemId: "list" });
    list.hydrate();
    const item = new Item(engine, list, { itemId: "first" });
    item.hydrate();
    const graph = new GraphController(engine, null, {
      adapter: { commit: (change) => change() },
    });
    graph.hydrate();
    const node = new NodeState(engine, graph, {
      id: "node",
      initialGeometry: { x: 0, y: 0 },
    });
    node.hydrate();
    const group = new GroupState(engine, graph, {
      id: "group",
      initialGeometry: { x: 0, y: 0 },
    });
    group.hydrate();
    const connector = new ConnectorState(engine, node, {
      id: "out",
      name: "out",
    });
    connector.hydrate();
    const line = new LineState(engine, connector, { id: "retained-line" });
    line.hydrate();
    const region = new ResizeRegionState(engine, node, "se");
    region.hydrate();
    const resources = [
      graph,
      camera,
      list,
      item,
      node,
      group,
      connector,
      line,
      region,
    ];
    const error = new Error("retire scene");
    const failedWork = new BaseObject(engine);
    failedWork.hydrate();
    failedWork.schedule(
      () => {
        throw error;
      },
      { stage: "READ_1" },
    );
    await environment.runFrame(16, false);
    expect(engine.failure?.error).toBe(error);
    expect(engine.global).toBeNull();
    for (const resource of resources) {
      expect(resource.destroyed).toBe(true);
      expect(() => resource.destroy(false)).not.toThrow();
    }
    expect(reported).toEqual([error]);
    engine.destroy();
    engine.destroy();
  } finally {
    environment.cleanup();
    if (previousReporter)
      Object.defineProperty(globalThis, "reportError", previousReporter);
    else Reflect.deleteProperty(globalThis, "reportError");
  }
});
