import { expect, test } from "bun:test";
import { ElementObject, Engine } from "@snap-engine/core";
import { mountObject } from "@snap-engine/core/internal";
import { createEngineEnvironment } from "../../_support/engine";

test("committed children wait for parents and release before them", async () => {
  const environment = createEngineEnvironment();
  const engine = new Engine();
  const parent = new ElementObject(engine);
  const child = new ElementObject(engine, parent);
  const events: string[] = [];
  const unmountChild = mountObject(child, parent, () => {
    events.push("child mounted");
    return () => {
      events.push("child released");
    };
  });
  const unmountParent = mountObject(parent, engine, () => {
    events.push("parent mounted");
    return () => {
      events.push("parent released");
    };
  });
  try {
    expect(events).toEqual([]);
    engine.assignDom(environment.document.createElement("div"));
    engine.hydrate();
    expect(child.hydrated).toBe(true);
    engine.destroy();
    expect(events).toEqual([
      "parent mounted",
      "child mounted",
      "child released",
      "parent released",
    ]);
  } finally {
    unmountChild();
    unmountParent();
    await Promise.resolve();
    engine.destroy();
    environment.cleanup();
  }
});

test("pending unmount cancels activation; native effect replay retains identity", async () => {
  const environment = createEngineEnvironment();
  const engine = new Engine();
  const pending = new ElementObject(engine);
  let acquisitions = 0;
  mountObject(pending, engine, () => {
    acquisitions++;
  })();
  await Promise.resolve();
  try {
    engine.assignDom(environment.document.createElement("div"));
    engine.hydrate();
    expect(pending.destroyed).toBe(true);
    expect(acquisitions).toBe(0);
    const object = new ElementObject(engine);
    const host = environment.document.createElement("div");
    const setup = () => {
      object.assignDom(host);
      return () => object.detachElement(host);
    };
    mountObject(object, engine, setup)();
    const unmount = mountObject(object, engine, setup);
    await Promise.resolve();
    expect(object.destroyed).toBe(false);
    expect(object.hydrated).toBe(true);
    expect(engine.query.get(ElementObject, object.id)).toBe(object);
    unmount();
    await Promise.resolve();
    expect(object.destroyed).toBe(true);
  } finally {
    engine.destroy();
    environment.cleanup();
  }
});

test("setup invalidated by parent deactivation releases its returned cleanup without failing the Engine", () => {
  const environment = createEngineEnvironment();
  const engine = environment.createEngine();
  const parent = new ElementObject(engine);
  const child = new ElementObject(engine);
  parent.hydrate();
  let releases = 0;
  try {
    const unmount = mountObject(
      child,
      parent,
      () => {
        parent.dehydrate();
        return () => {
          releases++;
        };
      },
      false,
    );
    expect(releases).toBe(1);
    expect(child.hydrated).toBe(false);
    expect(engine.failure).toBeNull();
    unmount();
    expect(releases).toBe(1);
  } finally {
    environment.cleanup();
  }
});
