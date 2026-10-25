import { expect, test } from "bun:test";
import { BaseObject } from "@snap-engine/core";
import { CameraControl } from "@snap-engine/snapzap";
import { Container, Item } from "@snap-engine/snapsort";
import {
  NodeMirror,
  GroupNodeMirror,
  ConnectorMirror,
  LineMirror,
  ResizeRegionMirror,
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
    const node = new NodeMirror(engine, null);
    node.hydrate();
    const group = new GroupNodeMirror(engine, null);
    group.hydrate();
    const connector = new ConnectorMirror(engine, node, { name: "out" });
    connector.hydrate();
    const line = new LineMirror(engine, connector);
    line.hydrate();
    const region = new ResizeRegionMirror(engine, node, "se");
    region.hydrate();
    const resources = [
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
      expect(resource.isDeleteRequested).toBe(true);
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
