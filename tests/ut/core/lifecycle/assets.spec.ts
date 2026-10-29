import { expect, test } from "bun:test";
import { Engine, ElementObject } from "@snap-engine/core";
import { createEngineEnvironment } from "../../_support/engine";

test("construction and DOM assignment remain inert inside an active engine", async () => {
  const environment = createEngineEnvironment();
  const engine = environment.createEngine();
  const parent = new ElementObject(engine);
  parent.hydrate();
  const child = new ElementObject(engine, parent);
  const element = environment.document.createElement("div");
  child.assignDom(element);
  child.worldTransform = { x: 24, y: 18 };
  try {
    expect(child.parent).toBe(parent);
    expect(parent.children).not.toContain(child);
    expect(engine.query.get(ElementObject, child.id)).toBeNull();
    expect(child.hydrated).toBe(false);
    let frames = 0;
    child.schedule(
      () => {
        frames++;
      },
      { stage: "WRITE_1" },
    );
    await environment.runFrame();
    expect(frames).toBe(0);
    child.hydrate();
    child.hydrate();
    expect(engine.query.get(ElementObject, child.id)).toBe(child);
    expect(parent.children.filter((entry) => entry === child)).toHaveLength(1);
    child.schedule(
      () => {
        frames++;
      },
      { stage: "WRITE_1" },
    );
    await environment.runFrame();
    expect(frames).toBe(1);
    child.dehydrate();
    expect(child.element).toBe(element);
    expect(child.worldTransform.x).toBe(24);
    expect(engine.query.get(ElementObject, child.id)).toBeNull();
    expect(parent.children).not.toContain(child);
    child.hydrate();
    expect(engine.query.get(ElementObject, child.id)).toBe(child);
  } finally {
    child.destroy(false);
    parent.destroy(false);
    environment.cleanup();
  }
});

test("assets require explicit parent activation and cancel queued work on dehydrate", async () => {
  const environment = createEngineEnvironment();
  const engine = new Engine();
  const parent = new ElementObject(engine);
  const child = new ElementObject(engine, parent);
  try {
    expect(() => child.hydrate()).toThrow("Engine");
    engine.assignDom(environment.document.createElement("div"));
    engine.hydrate();
    expect(() => child.hydrate()).toThrow("parent");
    expect(parent.hydrated).toBe(false);
    parent.hydrate();
    child.hydrate();
    let writes = 0;
    child.schedule(
      () => {
        writes++;
      },
      { stage: "WRITE_1" },
    );
    parent.dehydrate();
    expect(child.hydrated).toBe(false);
    await environment.runFrame(16, true);
    expect(writes).toBe(0);
    parent.hydrate();
    expect(child.hydrated).toBe(false);
    child.hydrate();
    child.schedule(
      () => {
        writes++;
      },
      { stage: "WRITE_1" },
    );
    await environment.runFrame(32, true);
    expect(writes).toBe(1);
  } finally {
    child.destroy(false);
    parent.destroy(false);
    engine.destroy();
    environment.cleanup();
  }
});

test("DOM replacement requires rehydration and destruction is terminal", () => {
  const environment = createEngineEnvironment();
  const engine = environment.createEngine();
  const object = new ElementObject(engine);
  const first = environment.document.createElement("div");
  const second = environment.document.createElement("div");
  try {
    object.assignDom(first);
    object.hydrate();
    object.assignDom(second);
    expect(object.hydrated).toBe(false);
    expect(object.element).toBe(second);
    expect(engine.query.get(ElementObject, object.id)).toBeNull();
    object.hydrate();
    expect(engine.query.get(ElementObject, object.id)).toBe(object);
    object.destroy(false);
    object.destroy(false);
    expect(() => object.hydrate()).toThrow("destroyed");
    expect(() => object.assignDom(first)).toThrow("destroyed");
  } finally {
    object.destroy(false);
    environment.cleanup();
  }
});

for (const reactivate of [false, true]) {
  test(`dehydrate cancels snapshotted work even when reactivated: ${reactivate}`, async () => {
    const environment = createEngineEnvironment();
    const engine = environment.createEngine();
    const first = new ElementObject(engine);
    const second = new ElementObject(engine);
    first.hydrate();
    second.hydrate();
    const events: string[] = [];
    try {
      first.schedule(
        () => {
          second.dehydrate();
          if (reactivate) second.hydrate();
        },
        { stage: "READ_1" },
      );
      second.schedule(
        () => {
          events.push("stale");
        },
        { stage: "READ_1" },
      );
      await environment.runFrame();
      expect(events).toEqual([]);
      second.hydrate();
      second.schedule(
        () => {
          events.push("fresh");
        },
        { stage: "READ_1" },
      );
      await environment.runFrame();
      expect(events).toEqual(["fresh"]);
    } finally {
      environment.cleanup();
    }
  });
}

test("dehydrate releases an awaited task and permits fresh frame work", async () => {
  const environment = createEngineEnvironment();
  const engine = environment.createEngine();
  const object = new ElementObject(engine);
  object.hydrate();
  let resolveTask!: () => void;
  const task = new Promise<void>((resolve) => {
    resolveTask = resolve;
  });
  let started = false;
  try {
    object.schedule(
      () => {
        started = true;
        return task;
      },
      { stage: "READ_1" },
    );
    const frame = environment.runFrame();
    expect(started).toBe(true);
    object.dehydrate();
    await frame;
    object.hydrate();
    let writes = 0;
    object.schedule(
      () => {
        writes++;
      },
      { stage: "WRITE_1" },
    );
    await environment.runFrame();
    expect(writes).toBe(1);
    resolveTask();
    await task;
    expect(engine.failure).toBeNull();
  } finally {
    resolveTask();
    environment.cleanup();
  }
});

test("teardown during activation cannot revive a destroyed object", () => {
  const environment = createEngineEnvironment();
  const engine = environment.createEngine();
  const object = new ElementObject(engine);
  object.assignDom(environment.document.createElement("div"));
  object.event.dom.bound = () => object.destroy(false);
  try {
    object.hydrate();
    expect(object.destroyed).toBe(true);
    expect(object.hydrated).toBe(false);
    expect(engine.query.get(ElementObject, object.id)).toBeNull();
  } finally {
    environment.cleanup();
  }
});

test("active membership follows reparenting and is released independently of authored parentage", () => {
  const environment = createEngineEnvironment();
  const engine = environment.createEngine();
  const first = new ElementObject(engine);
  const second = new ElementObject(engine);
  const child = new ElementObject(engine);
  first.hydrate();
  second.hydrate();
  child.hydrate();
  child.worldTransform = { x: 40, y: 20 };
  try {
    for (const parent of [first, second, null, first]) {
      child.parent = parent;
      child.dehydrate();
      expect(first.children).not.toContain(child);
      expect(second.children).not.toContain(child);
      expect(first.transformChildren).not.toContain(child);
      expect(second.transformChildren).not.toContain(child);
      expect(child.parent).toBe(parent);
      child.hydrate();
      expect(child.worldTransform.x).toBe(40);
      if (parent)
        expect(parent.children.filter((value) => value === child)).toHaveLength(
          1,
        );
    }
    second.dehydrate();
    expect(() => second.appendChild(child)).toThrow("parent");
    expect(child.parent).toBe(first);
  } finally {
    environment.cleanup();
  }
});

test("input and collider ownership are silent before hydration and reconnect after deactivation", async () => {
  const { CollisionEngine, RectCollider } =
    await import("@snap-engine/core/collision");
  const { pointerEvent } = await import("../_support/input");
  const environment = createEngineEnvironment();
  const engine = environment.createEngine();
  engine.setCollisionEngine(new CollisionEngine());
  const object = new ElementObject(engine);
  const element = environment.document.createElement("div");
  engine.containerElement!.append(element);
  object.assignDom(element);
  const collider = new RectCollider(engine, object, 0, 0, 20, 20);
  object.addCollider(collider);
  let targeted = 0;
  let global = 0;
  object.event.input.pointerDown = () => {
    targeted++;
  };
  object.event.dom.bound = () => {
    object.event.global.pointerDown = () => {
      global++;
    };
  };
  const press = (pointerId: number) => {
    element.dispatchEvent(
      pointerEvent(environment.dom.window, "pointerdown", {
        x: 5,
        y: 5,
        buttons: 1,
        pointerId,
      }),
    );
    element.dispatchEvent(
      pointerEvent(environment.dom.window, "pointerup", {
        x: 5,
        y: 5,
        buttons: 0,
        pointerId,
      }),
    );
  };
  try {
    press(1);
    expect(targeted).toBe(0);
    expect(engine.collisionEngine!.queryPoint({ x: 5, y: 5 })).toEqual([]);
    object.hydrate();
    press(2);
    expect(targeted).toBe(1);
    expect(global).toBe(1);
    expect(engine.collisionEngine!.queryPoint({ x: 5, y: 5 })).toEqual([
      collider,
    ]);
    object.dehydrate();
    press(3);
    expect(targeted).toBe(1);
    expect(global).toBe(1);
    expect(engine.collisionEngine!.queryPoint({ x: 5, y: 5 })).toEqual([]);
    object.hydrate();
    press(4);
    expect(targeted).toBe(2);
    expect(global).toBe(2);
  } finally {
    environment.cleanup();
  }
});
