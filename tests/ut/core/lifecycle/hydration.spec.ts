import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { Engine, ElementObject } from "@snap-engine/core";
import { DebugRenderer } from "@snap-engine/core/debug";
import { createEngineEnvironment } from "../../_support/engine";

test("public packages import and inert Engines dispose in a server process", () => {
  const result = spawnSync(
    process.execPath,
    [
      "--eval",
      `
    import { Engine, ElementObject } from "@snap-engine/core";
import { DebugRenderer } from "@snap-engine/core/debug";
    import { CameraControl, Background } from "@snap-engine/snapzap";
    import { Container, Item } from "@snap-engine/snapsort";
    import { GraphController, NodeState, ConnectorState, LineState, GroupState, ResizeRegionState, RectSelectController } from "@snap-engine/snapline";
    if (typeof window !== "undefined") throw new Error("expected a server process");
    const engine = new Engine();
    if (engine.hydrated || engine.global !== null) throw new Error("constructor activated runtime");
    const graph = new GraphController(engine, null, { adapter: { commit: change => change() } });
    const node = new NodeState(engine, graph, { id: "node", initialGeometry: { x: 0, y: 0 } });
    const connector = new ConnectorState(engine, node, { id: "port", name: "port" });
    const container = new Container(engine, null, { itemId: "list" });
    const assets = [node, connector, container, new Item(engine, container, { itemId: "item" }),
      new ElementObject(engine), new CameraControl(engine, null), new Background(engine, null),
      new LineState(engine, connector, { id: "line" }), new GroupState(engine, graph, { id: "group", initialGeometry: { x: 0, y: 0 } }),
      new ResizeRegionState(engine, node, "e"), new RectSelectController(engine, graph), graph];
    for (const asset of assets) {
      if (asset.hydrated) throw new Error("constructor activated an asset");
      asset.destroy(false);
    }
    engine.destroy();
    engine.destroy();
  `,
    ],
    { cwd: process.cwd(), encoding: "utf8" },
  );
  expect(result.stderr).toBe("");
  expect(result.status).toBe(0);
});

test("activation is explicit, idempotent, and terminal after destruction", () => {
  const environment = createEngineEnvironment();
  const engine = new Engine();
  try {
    const inert = new ElementObject(engine);
    expect(inert.hydrated).toBe(false);
    expect(() => inert.hydrate()).toThrow("Engine");
    inert.destroy(false);
    expect(() => engine.hydrate()).toThrow("container");
    const element = environment.document.createElement("div");
    engine.assignDom(element);
    expect(engine.global).toBeNull();
    let notifications = 0;
    engine.event.container.assigned["test"] = () => {
      notifications++;
    };
    engine.hydrate();
    const input = engine.input;
    engine.hydrate();
    expect(engine.input).toBe(input);
    expect(notifications).toBe(1);
    const object = new ElementObject(engine);
    object.destroy(false);
    engine.destroy();
    expect(engine.hydrated).toBe(false);
    expect(() => engine.hydrate()).toThrow("destroyed");
  } finally {
    engine.destroy();
    environment.cleanup();
  }
});

test("a failed browser activation can retry without duplicating its notification", () => {
  const environment = createEngineEnvironment();
  const engine = new Engine();
  const Observer = globalThis.ResizeObserver;
  class ActivationRenderer extends DebugRenderer {
    enables = 0;
    /** Counts browser activation without requiring a native Canvas in JSDOM. */
    override enable(): void {
      this.enables++;
    }
  }
  const renderer = new ActivationRenderer();
  engine.enableDebug(renderer);
  try {
    engine.assignDom(environment.document.createElement("div"));
    globalThis.ResizeObserver = class extends Observer {
      override observe() {
        throw new Error("observer unavailable");
      }
    };
    expect(() => engine.hydrate()).toThrow("observer unavailable");
    expect(engine.hydrated).toBe(false);
    expect(engine.global).toBeNull();
    globalThis.ResizeObserver = Observer;
    engine.hydrate();
    expect(engine.hydrated).toBe(true);
    expect(engine.debugRenderer).toBe(renderer);
    expect(renderer.enables).toBe(1);
  } finally {
    globalThis.ResizeObserver = Observer;
    engine.destroy();
    environment.cleanup();
  }
});
