import { expect, test } from "bun:test";
import {
  BaseObject,
  Camera,
  CoreObject,
  ElementObject,
  Engine,
} from "@snap-engine/core";
import { testEnvironment, useEngineEnvironment } from "../../_support/engine";

useEngineEnvironment();

test("inert engines and constructed objects have identities without becoming discoverable", () => {
  const engine = new Engine();
  const first = new CoreObject(engine);
  const second = new BaseObject(engine);
  try {
    expect(first.id).toBeTruthy();
    expect(second.id).toBeTruthy();
    expect(first.id).not.toBe(second.id);
    expect(engine.query.all(CoreObject)).toEqual([]);
    expect(engine.query.get(CoreObject, first.id)).toBeNull();
    expect(engine.query.get(BaseObject)).toBeNull();
  } finally {
    first.destroy(false);
    second.destroy(false);
    engine.destroy();
  }
});

test("typed discovery includes subclasses, uses runtime identities, and stays engine-local", () => {
  const environment = testEnvironment();
  const engine = environment.createEngine();
  const sibling = environment.createEngine();
  class CustomObject extends BaseObject {}
  const first = new CustomObject(engine);
  const second = new ElementObject(engine);
  const foreign = new CustomObject(sibling);
  first.hydrate();
  second.hydrate();
  foreign.hydrate();

  expect(engine.query.get(CustomObject)).toBe(first);
  expect(engine.query.get(BaseObject, first.id)).toBe(first);
  expect(engine.query.get(ElementObject, first.id)).toBeNull();
  expect(engine.query.get(CustomObject, foreign.id)).toBeNull();
  expect(engine.query.all(BaseObject)).toEqual([first, second]);
  expect(sibling.query.all(CustomObject)).toEqual([foreign]);
  expect(first.id).not.toBe(foreign.id);
});

test("publication follows successful activation and removal precedes deactivation hooks", () => {
  const engine = testEnvironment().createEngine();
  let duringActivation: CoreObject | null | undefined;
  let duringDeactivation: CoreObject | null | undefined;
  class ObservedObject extends CoreObject {
    /** Probes public visibility while subclass activation is still unfinished. */
    protected override hydrateResources(): void {
      super.hydrateResources();
      duringActivation = engine.query.get(ObservedObject, this.id);
    }

    /** Probes public visibility before subclass resource release completes. */
    protected override dehydrateResources(): void {
      duringDeactivation = engine.query.get(ObservedObject, this.id);
      super.dehydrateResources();
    }
  }
  const object = new ObservedObject(engine);
  object.hydrate();
  const identity = object.id;
  expect(duringActivation).toBeNull();
  expect(engine.query.get(ObservedObject)).toBe(object);
  object.dehydrate();
  expect(duringDeactivation).toBeNull();
  expect(engine.query.all(ObservedObject)).toEqual([]);
  object.hydrate();
  expect(object.id).toBe(identity);
  expect(engine.query.get(ObservedObject, identity)).toBe(object);
  object.destroy(false);
  expect(engine.query.get(ObservedObject)).toBeNull();
});

test("terminal resource cleanup cannot rediscover an object that is already being destroyed", () => {
  const engine = testEnvironment().createEngine();
  let duringDestruction: CoreObject | null | undefined;
  class RetiringObject extends CoreObject {
    /** Queries from a consumer cleanup hook before the ordinary deactivation phase. */
    protected override destroyResources(removeElement: boolean): void {
      duringDestruction = engine.query.get(RetiringObject, this.id);
      super.destroyResources(removeElement);
    }
  }
  const object = new RetiringObject(engine);
  object.hydrate();
  object.destroy(false);
  expect(duringDestruction).toBeNull();
  expect(engine.query.get(RetiringObject)).toBeNull();
});

test("failed subclass activation never escapes into query snapshots and can be retried", async () => {
  const engine = testEnvironment().createEngine();
  let fail = true;
  class RetriableObject extends BaseObject {
    /** Fails after BaseObject acquisition to exercise the entire activation transaction. */
    protected override hydrateResources(): void {
      super.hydrateResources();
      expect(engine.query.get(RetriableObject, this.id)).toBeNull();
      if (fail) throw new Error("incomplete activation");
    }
  }
  const snapshots: (readonly BaseObject[])[] = [];
  const stop = engine.query.subscribe(BaseObject, (objects) =>
    snapshots.push(objects),
  );
  const object = new RetriableObject(engine);
  expect(() => object.hydrate()).toThrow("incomplete activation");
  await Promise.resolve();
  expect(engine.query.get(RetriableObject)).toBeNull();
  expect(snapshots).toEqual([[]]);

  fail = false;
  object.hydrate();
  await Promise.resolve();
  expect(engine.query.get(RetriableObject)).toBe(object);
  expect(snapshots.at(-1)).toEqual([object]);
  stop();
});

test("nested activation becomes discoverable only after every ancestor succeeds", async () => {
  const engine = testEnvironment().createEngine();
  const observedChildren: (BaseObject | null)[] = [];
  const snapshots: (readonly BaseObject[])[] = [];
  let activeResources = 0;
  class Child extends BaseObject {
    /** Acquires a resource to prove failed ancestor activation rolls the child back. */
    protected override hydrateResources(): void {
      super.hydrateResources();
      activeResources++;
      this.ownHydrationCleanup(() => {
        activeResources--;
      });
    }
  }
  class Parent extends BaseObject {
    readonly child = new Child(this.engine, this);
    shouldFail = true;

    /** Activates a child before the ancestor transaction has committed. */
    protected override hydrateResources(): void {
      super.hydrateResources();
      this.child.hydrate();
      observedChildren.push(engine.query.get(Child, this.child.id));
      expect(engine.query.all(BaseObject)).toEqual([]);
      if (this.shouldFail) throw new Error("ancestor activation failed");
    }
  }
  const stop = engine.query.subscribe(BaseObject, (values) =>
    snapshots.push(values),
  );
  const parent = new Parent(engine);
  expect(() => parent.hydrate()).toThrow("ancestor activation failed");
  expect(observedChildren).toEqual([null]);
  expect(activeResources).toBe(0);
  expect(parent.child.hydrated).toBe(false);
  await Promise.resolve();
  expect(snapshots).toEqual([[]]);

  parent.shouldFail = false;
  parent.hydrate();
  expect(observedChildren).toEqual([null, null]);
  expect(activeResources).toBe(1);
  expect(engine.query.get(Parent)).toBe(parent);
  expect(engine.query.get(Child)).toBe(parent.child);
  await Promise.resolve();
  expect(snapshots).toHaveLength(2);
  expect(snapshots[1]).toHaveLength(2);
  expect(snapshots[1]).toContain(parent);
  expect(snapshots[1]).toContain(parent.child);
  parent.destroy(false);
  expect(activeResources).toBe(0);
  stop();
});

const lifecycleOwnerTypes: readonly (typeof CoreObject)[] = [
  CoreObject,
  BaseObject,
];
for (const OwnerBase of lifecycleOwnerTypes) {
  test(`engine failure during ${OwnerBase.name} activation releases unpublished resources before browser services`, () => {
    const environment = testEnvironment();
    const engine = environment.createEngine();
    const sibling = environment.createEngine();
    const global = engine.global;
    const input = engine.input;
    const failure = new Error("failed while acquiring resources");
    const cleanupWithServices: boolean[] = [];
    let resources = 0;
    class ActivatingOwner extends OwnerBase {
      /** Fails the engine from a lifecycle owner that has not been published yet. */
      protected override hydrateResources(): void {
        super.hydrateResources();
        resources++;
        this.ownHydrationCleanup(() => {
          resources--;
          cleanupWithServices.push(
            engine.global === global && engine.input === input,
          );
        });
        engine.fail(failure, "activation-test");
      }
    }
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
      const owner = new ActivatingOwner(engine);
      owner.hydrate();
      expect(resources).toBe(0);
      expect(cleanupWithServices).toEqual([true]);
      expect(owner.destroyed).toBe(true);
      expect(owner.hydrated).toBe(false);
      expect(engine.query.get(ActivatingOwner, owner.id)).toBeNull();
      expect(engine.query.all(CoreObject)).toEqual([]);
      expect(engine.global).toBeNull();
      expect(engine.failure).toEqual({
        error: failure,
        source: "activation-test",
      });
      expect(reported).toEqual([failure]);

      const healthy = new BaseObject(sibling);
      healthy.hydrate();
      expect(sibling.hydrated).toBe(true);
      expect(sibling.query.get(BaseObject, healthy.id)).toBe(healthy);
      healthy.dehydrate();
      expect(sibling.query.get(BaseObject, healthy.id)).toBeNull();
      healthy.hydrate();
      expect(sibling.query.get(BaseObject, healthy.id)).toBe(healthy);
    } finally {
      if (previousReporter)
        Object.defineProperty(globalThis, "reportError", previousReporter);
      else Reflect.deleteProperty(globalThis, "reportError");
    }
  });
}

test("subscriptions prime immediately, publish completed membership, and retain independent collection snapshots", async () => {
  const engine = testEnvironment().createEngine();
  const sibling = testEnvironment().createEngine();
  const snapshots: (readonly ElementObject[])[] = [];
  const stop = engine.query.subscribe(ElementObject, (objects) =>
    snapshots.push(objects),
  );
  expect(snapshots).toEqual([[]]);
  const first = new ElementObject(engine);
  const second = new ElementObject(engine);
  first.hydrate();
  second.hydrate();
  expect(engine.query.all(ElementObject)).toEqual([first, second]);
  await Promise.resolve();
  expect(snapshots.at(-1)).toEqual([first, second]);
  const retained = snapshots.at(-1)!;
  expect(Object.isFrozen(retained)).toBe(true);
  expect(Reflect.set(retained, "length", 0)).toBe(false);

  const deliveries = snapshots.length;
  first.worldTransform = { x: 20, y: 30 };
  const foreign = new ElementObject(sibling);
  foreign.hydrate();
  await Promise.resolve();
  expect(snapshots).toHaveLength(deliveries);

  first.dehydrate();
  expect(engine.query.all(ElementObject)).toEqual([second]);
  await Promise.resolve();
  expect(snapshots.at(-1)).toEqual([second]);
  expect(retained).toEqual([first, second]);
  stop();
  stop();
  const stoppedAt = snapshots.length;
  second.destroy(false);
  await Promise.resolve();
  expect(snapshots).toHaveLength(stoppedAt);
});

test("a subscription can remove itself and another subscription during membership delivery", async () => {
  const engine = testEnvironment().createEngine();
  let stopFirst = () => {};
  let stopSecond = () => {};
  const firstDeliveries: (readonly BaseObject[])[] = [];
  const secondDeliveries: (readonly BaseObject[])[] = [];
  stopFirst = engine.query.subscribe(BaseObject, (objects) => {
    firstDeliveries.push(objects);
    if (objects.length) {
      stopFirst();
      stopSecond();
    }
  });
  stopSecond = engine.query.subscribe(BaseObject, (objects) =>
    secondDeliveries.push(objects),
  );
  const object = new BaseObject(engine);
  object.hydrate();
  await Promise.resolve();
  expect(firstDeliveries).toEqual([[], [object]]);
  expect(secondDeliveries).toEqual([[]]);
  object.dehydrate();
  await Promise.resolve();
  expect(firstDeliveries).toHaveLength(2);
  expect(secondDeliveries).toHaveLength(1);
});

test("ambiguous type-only lookups require an explicit runtime identity", () => {
  const engine = testEnvironment().createEngine();
  const first = new ElementObject(engine);
  const second = new ElementObject(engine);
  first.hydrate();
  second.hydrate();
  expect(() => engine.query.get(ElementObject)).toThrow(/ambig/i);
  expect(engine.query.get(ElementObject, first.id)).toBe(first);
  expect(engine.query.get(ElementObject, second.id)).toBe(second);
  first.dehydrate();
  expect(engine.query.get(ElementObject)).toBe(second);
});

test("production ambiguity returns no arbitrary owner and diagnoses the conflict until it resolves", () => {
  const engine = testEnvironment().createEngine();
  const first = new ElementObject(engine);
  const second = new ElementObject(engine);
  first.hydrate();
  second.hydrate();
  const previousEnvironment = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  try {
    expect(engine.query.get(ElementObject)).toBeNull();
    expect(engine.query.diagnostics).toEqual([
      {
        code: "ambiguous-type",
        type: "ElementObject",
        ids: [first.id, second.id],
      },
    ]);
    first.dehydrate();
    expect(engine.query.get(ElementObject)).toBe(second);
    expect(engine.query.diagnostics).toEqual([]);
  } finally {
    if (previousEnvironment === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousEnvironment;
  }
});

test("destroying an engine clears its public inventory while a neighbor remains usable", async () => {
  const environment = testEnvironment();
  const engine = environment.createEngine();
  const sibling = environment.createEngine();
  const object = new BaseObject(engine);
  const foreign = new BaseObject(sibling);
  object.hydrate();
  foreign.hydrate();
  engine.destroy();
  expect(engine.query.all(CoreObject)).toEqual([]);
  expect(engine.query.get(BaseObject, object.id)).toBeNull();
  expect(sibling.query.get(BaseObject)).toBe(foreign);
  const replacement = new BaseObject(sibling);
  replacement.hydrate();
  await Promise.resolve();
  expect(sibling.query.all(BaseObject)).toEqual([foreign, replacement]);
});

test("engine teardown releases resources acquired by custom CoreObjects", () => {
  const engine = testEnvironment().createEngine();
  let resources = 0;
  class ResourceOwner extends CoreObject {
    /** Models a custom lifecycle participant without scheduler or DOM resources. */
    protected override hydrateResources(): void {
      resources++;
      this.ownHydrationCleanup(() => {
        resources--;
      });
    }
  }
  const owner = new ResourceOwner(engine);
  owner.hydrate();
  expect(engine.query.get(ResourceOwner)).toBe(owner);
  expect(resources).toBe(1);
  engine.destroy();
  expect(resources).toBe(0);
  expect(owner.hydrated).toBe(false);
  expect(engine.query.get(ResourceOwner)).toBeNull();
});

test("camera discovery follows the active camera slot rather than construction or view changes", async () => {
  const engine = testEnvironment().createEngine();
  const first = new Camera(engine);
  const second = new Camera(engine);
  const snapshots: (readonly Camera[])[] = [];
  const stop = engine.query.subscribe(Camera, (cameras) =>
    snapshots.push(cameras),
  );
  expect(engine.query.get(Camera)).toBe(engine.camera);
  expect(engine.query.all(Camera)).not.toContain(first);
  expect(engine.query.all(Camera)).not.toContain(second);
  engine.camera = first;
  expect(engine.query.get(Camera)).toBe(first);
  expect(engine.query.get(Camera, first.id)).toBe(first);
  await Promise.resolve();
  expect(snapshots.at(-1)).toEqual([first]);
  const count = snapshots.length;
  first.worldPosition = { x: 20, y: 10 };
  await Promise.resolve();
  expect(snapshots).toHaveLength(count);
  engine.camera = second;
  expect(engine.query.get(Camera)).toBe(second);
  expect(engine.query.get(Camera, first.id)).toBeNull();
  await Promise.resolve();
  expect(snapshots.at(-1)).toEqual([second]);
  engine.camera = null;
  expect(engine.query.all(Camera)).toEqual([]);
  await Promise.resolve();
  expect(snapshots.at(-1)).toEqual([]);
  stop();
});
