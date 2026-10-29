import { expect, test } from "bun:test";
import { Engine, ElementObject } from "@snap-engine/core";
import { mountObject } from "@snap-engine/core/internal";
import { testEnvironment, useEngineEnvironment } from "../../_support/engine";

useEngineEnvironment();

test("named container handlers replace and clear independently of camera listeners", () => {
  const environment = testEnvironment();
  const engine = environment.createEngine();
  const host = engine.containerElement!;
  let bounds = new environment.dom.window.DOMRect(10, 20, 800, 600);
  host.getBoundingClientRect = () => bounds;
  engine.assignDom(host);
  const calls: string[] = [];
  engine.event.container.moved.camera = () => {
    calls.push("old");
  };
  engine.event.container.moved.camera = function ({ bounds }) {
    expect(this).toBe(engine);
    calls.push(`camera:${bounds.width}`);
  };
  engine.event.container.moved.layout = () => {
    calls.push("layout");
  };

  environment.dom.window.dispatchEvent(
    new environment.dom.window.Event("scroll"),
  );
  expect(calls).toEqual(["camera:800", "layout"]);
  expect(engine.camera?.containerOffsetX).toBe(10);
  expect(engine.camera?.viewportWidth).toBe(800);

  engine.event.container.moved.camera = null;
  bounds = new environment.dom.window.DOMRect(30, 40, 900, 700);
  environment.dom.window.dispatchEvent(
    new environment.dom.window.Event("scroll"),
  );
  expect(calls).toEqual(["camera:800", "layout", "layout"]);
  expect(engine.camera?.containerOffsetX).toBe(30);
  expect(engine.camera?.viewportWidth).toBe(900);
});

test("application container slots coexist with private binding activation and teardown", async () => {
  const environment = testEnvironment();
  const engine = new Engine();
  const object = new ElementObject(engine);
  const calls: string[] = [];
  const unmount = mountObject(object, engine, () => {
    calls.push("bound");
    return () => {
      calls.push("released");
    };
  });
  engine.event.container.assigned.binding = () => {
    calls.push("obsolete");
  };
  engine.event.container.assigned.binding = () => {
    calls.push("application");
  };
  try {
    engine.assignDom(environment.document.createElement("div"));
    expect(calls).toEqual([]);
    engine.hydrate();
    expect(object.hydrated).toBe(true);
    expect(calls).toEqual(["bound", "application"]);
    engine.event.container.assigned.binding = null;
    engine.destroy();
    expect(object.hydrated).toBe(false);
    expect(calls).toEqual(["bound", "application", "released"]);
  } finally {
    unmount();
    await Promise.resolve();
    engine.destroy();
  }
});
