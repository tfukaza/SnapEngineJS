import { afterEach, beforeEach, expect, test } from "bun:test";
import {
  BaseObject,
  ElementObject,
  type Engine,
  type EngineFailure,
} from "@snap-engine/core";
import type { FrameStage } from "@snap-engine/core";
import { createEngineEnvironment } from "../../_support/engine";

let reported: unknown[];
let previousReporter: PropertyDescriptor | undefined;
beforeEach(() => {
  reported = [];
  previousReporter = Object.getOwnPropertyDescriptor(globalThis, "reportError");
  Object.defineProperty(globalThis, "reportError", {
    configurable: true,
    value: (error: unknown) => reported.push(error),
  });
});
afterEach(() => {
  if (previousReporter)
    Object.defineProperty(globalThis, "reportError", previousReporter);
  else Reflect.deleteProperty(globalThis, "reportError");
});

const stages: FrameStage[] = [
  "READ_1",
  "WRITE_1",
  "READ_2",
  "WRITE_2",
  "READ_3",
  "WRITE_3",
];
for (const stage of stages) {
  test(`a failure in ${stage} retires only its engine and cancels its remaining work`, async () => {
    const environment = createEngineEnvironment();
    try {
      const failed = environment.createEngine();
      const healthy = environment.createEngine();
      const object = new BaseObject(failed);
      object.hydrate();
      const other = new BaseObject(healthy);
      other.hydrate();
      const error = new Error(`${stage} failed`);
      const calls: string[] = [];
      object.schedule(
        () => {
          throw error;
        },
        { stage },
      );
      object.schedule(
        () => {
          calls.push("retired");
        },
        { stage },
      );
      object.schedule(
        () => {
          calls.push("retired future work");
        },
        { stage: "WRITE_3" },
      );
      for (const otherStage of stages)
        other.schedule(
          () => {
            calls.push(otherStage);
          },
          { stage: otherStage },
        );
      let frames = 0;
      healthy.frameController.callbacks.healthProbe = {
        callback: () => {
          frames++;
        },
      };
      await environment.runFrame();
      expect(calls).toEqual(stages);
      expect(failed.failure).toEqual({ error, source: stage });
      expect(failed.hydrated).toBe(false);
      expect(failed.query.get(BaseObject, object.id)).toBeNull();
      expect(failed.containerElement?.textContent).toBe("Aw, Snap (Engine)");
      expect(() => failed.hydrate()).toThrow("crashed");
      object.schedule(
        () => {
          calls.push("late work");
        },
        { stage },
      );
      await environment.runFrame();
      expect(calls).toEqual(stages);
      expect(frames).toBe(2);
      expect(environment.global.currentStage).toBe("IDLE");
      expect(reported).toEqual([error]);
      expect(() => object.destroy()).not.toThrow();
      failed.destroy();
      failed.destroy();
    } finally {
      environment.cleanup();
    }
  });
}

for (const phase of [
  "processFrame",
  "processCollisions",
  "processAnimations",
  "processPostRender",
] as const) {
  test(`an uncaught ${phase} error cannot stop the shared frame loop`, async () => {
    const environment = createEngineEnvironment();
    try {
      const failed = environment.createEngine();
      const healthy = environment.createEngine();
      let ticks = 0;
      healthy.frameController.callbacks.healthProbe = {
        callback: () => {
          ticks++;
        },
      };
      failed[phase] = () => {
        throw new Error(phase);
      };
      await environment.runFrame();
      await environment.runFrame();
      expect(failed.failure?.error).toBeInstanceOf(Error);
      expect(ticks).toBe(2);
      expect(reported).toHaveLength(1);
    } finally {
      environment.cleanup();
    }
  });
}

for (const source of ["frame", "stage", "container"] as const) {
  test(`a returned ${source} rejection retires its engine`, async () => {
    const environment = createEngineEnvironment();
    try {
      const failed = environment.createEngine();
      environment.createEngine();
      const error = new Error("async failure");
      const reject = async () => {
        throw error;
      };
      if (source === "frame")
        failed.frameController.callbacks.fail = { callback: reject };
      else if (source === "stage") {
        const failedWork = new BaseObject(failed);
        failedWork.hydrate();
        failedWork.schedule(reject, { stage: "WRITE_2" });
      } else {
        failed.event.container.assigned["reject"] = reject;
        failed.assignDom(failed.containerElement!);
      }
      await environment.runFrame();
      expect(failed.failure?.error).toBe(error);
      await environment.runFrame();
      expect(reported).toEqual([error]);
    } finally {
      environment.cleanup();
    }
  });
}

test("failure presentation waits for IDLE and framework-owned DOM remains untouched by Core", async () => {
  const environment = createEngineEnvironment();
  try {
    const engine = environment.createEngine();
    const host = engine.containerElement!;
    const child = environment.document.createElement("span");
    host.appendChild(child);
    const failures: EngineFailure[] = [];
    engine.assignDom(host, {
      renderFailure: (failure) => {
        expect(environment.global.currentStage).toBe("IDLE");
        expect(host.firstChild).toBe(child);
        failures.push(failure);
      },
    });
    const failedWork = new BaseObject(engine);
    failedWork.hydrate();
    failedWork.schedule(
      () => {
        throw new Error("read failed");
      },
      { stage: "READ_1" },
    );
    await environment.runFrame(16, false);
    expect(failures).toEqual([engine.failure!]);
    expect(host.firstChild).toBe(child);
  } finally {
    environment.cleanup();
  }
});

test("failed subclass cleanup cannot retain Core observers or prevent replacement-engine startup", async () => {
  const environment = createEngineEnvironment();
  const cleanupError = new Error("cleanup failed");
  let replacement: Engine | undefined;
  class BrokenObject extends ElementObject {
    /** Models a failed integration finalizer that also mounts another engine. */
    override destroy(): void {
      replacement = environment.createEngine();
      throw cleanupError;
    }
  }
  try {
    const failed = environment.createEngine();
    const object = new BrokenObject(failed);
    object.hydrate();
    object.element = environment.document.createElement("div");
    object.hydrate();
    const error = new Error("initial failure");
    failed.frameController.callbacks.fail = {
      callback: () => {
        throw error;
      },
    };
    await environment.runFrame();
    expect(object.element).toBeNull();
    expect(object.destroyed).toBe(true);
    expect(failed.failure?.error).toBe(error);
    expect(reported).toEqual([cleanupError, error]);
    let frames = 0;
    replacement!.frameController.callbacks.healthProbe = {
      callback: () => {
        frames++;
      },
    };
    await environment.runFrame();
    expect(frames).toBe(1);
  } finally {
    environment.cleanup();
  }
});

test("the last engine can fail, stop its clock, and be replaced later", async () => {
  const environment = createEngineEnvironment();
  try {
    const failed = environment.createEngine();
    failed.frameController.callbacks.fail = {
      callback: () => {
        throw "failed";
      },
    };
    await environment.runFrame(16, false);
    expect(failed.failure?.error).toBe("failed");
    const replacement = environment.createEngine();
    let frames = 0;
    replacement.frameController.callbacks.healthProbe = {
      callback: () => {
        frames++;
      },
    };
    await environment.runFrame();
    expect(frames).toBe(1);
  } finally {
    environment.cleanup();
  }
});

for (const source of ["input", "object.dom"] as const) {
  test(`async ${source} callbacks retain their engine's failure boundary`, async () => {
    const environment = createEngineEnvironment();
    try {
      const failed = environment.createEngine();
      environment.createEngine();
      const object = new ElementObject(failed);
      object.hydrate();
      const error = new Error("asynchronous object callback");
      const reject = async () => {
        throw error;
      };
      if (source === "input") {
        object.event.input.pointerDown = reject;
        object.element = failed.containerElement;
        object.hydrate();
        failed.containerElement!.dispatchEvent(
          new environment.dom.window.MouseEvent("pointerdown", {
            bubbles: true,
          }),
        );
      } else {
        object.event.dom.bound = reject;
        object.element = failed.containerElement;
        object.hydrate();
      }
      await environment.runFrame();
      expect(failed.failure).toEqual({ error, source });
      expect(reported).toEqual([error]);
    } finally {
      environment.cleanup();
    }
  });
}

test("object observer callback errors retire only their owning engine", async () => {
  const environment = createEngineEnvironment();
  const Observer = globalThis.ResizeObserver;
  const callbacks: ResizeObserverCallback[] = [];
  try {
    const failed = environment.createEngine();
    const healthy = environment.createEngine();
    globalThis.ResizeObserver = class extends Observer {
      constructor(callback: ResizeObserverCallback) {
        super(callback);
        callbacks.push(callback);
      }
    };
    const object = new ElementObject(failed);
    object.hydrate();
    object.element = failed.containerElement;
    object.hydrate();
    const error = new Error("resize failed");
    object.event.dom.resized = () => {
      throw error;
    };
    callbacks[0]([], {} as ResizeObserver);
    expect(failed.failure?.error).toBe(error);
    let frames = 0;
    healthy.frameController.callbacks.healthProbe = {
      callback: () => {
        frames++;
      },
    };
    await environment.runFrame();
    expect(frames).toBe(1);
    expect(reported).toEqual([error]);
  } finally {
    globalThis.ResizeObserver = Observer;
    environment.cleanup();
  }
});

test("a throwing frame subscriber skips its later subscribers while a neighbor continues", async () => {
  const environment = createEngineEnvironment();
  try {
    const failed = environment.createEngine();
    const healthy = environment.createEngine();
    const calls: string[] = [];
    failed.frameController.callbacks.fail = {
      callback: () => {
        throw new Error("frame failed");
      },
    };
    failed.frameController.callbacks.afterFailure = {
      callback: () => {
        calls.push("retired");
      },
    };
    healthy.frameController.callbacks.healthProbe = {
      callback: () => {
        calls.push("healthy");
      },
    };
    await environment.runFrame();
    await environment.runFrame();
    expect(calls).toEqual(["healthy", "healthy"]);
    expect(reported).toHaveLength(1);
  } finally {
    environment.cleanup();
  }
});

test("a throwing resource hook still releases Core state once before its engine retires", async () => {
  const environment = createEngineEnvironment();
  const error = new Error("resource cleanup failed");
  class BrokenResource extends ElementObject {
    disposals = 0;
    /** Models an integration that throws before reaching its parent cleanup hook. */
    protected override destroyResources(): void {
      this.disposals++;
      this.destroy(false);
      throw error;
    }
  }
  try {
    const failed = environment.createEngine();
    const healthy = environment.createEngine();
    const object = new BrokenResource(failed);
    object.element = environment.document.createElement("div");
    object.hydrate();
    object.schedule(() => object.destroy(false), { stage: "READ_1" });
    await environment.runFrame();
    expect(failed.failure?.error).toBe(error);
    expect(object.element).toBeNull();
    expect(object.destroyed).toBe(true);
    expect(object.disposals).toBe(1);
    expect(() => object.destroy(false)).not.toThrow();
    expect(object.disposals).toBe(1);
    let ticks = 0;
    healthy.frameController.callbacks.healthProbe = {
      callback: () => {
        ticks++;
      },
    };
    await environment.runFrame();
    expect(ticks).toBe(1);
    expect(reported).toEqual([error]);
  } finally {
    environment.cleanup();
  }
});

for (const source of ["frame", "READ_1"] as const) {
  test(`a nested callback failure unwinds ${source} work before later side effects`, async () => {
    const environment = createEngineEnvironment();
    try {
      const failed = environment.createEngine();
      const healthy = environment.createEngine();
      const object = new ElementObject(failed);
      object.hydrate();
      const error = new Error("nested callback failed");
      const effects: string[] = [];
      object.event.dom.resized = () => {
        throw error;
      };
      const work = () => {
        object.event.dom.resized?.();
        effects.push("continued after failure");
      };
      if (source === "frame")
        failed.frameController.callbacks.fail = { callback: work };
      else object.schedule(work, { stage: source });
      healthy.frameController.callbacks.healthProbe = {
        callback: () => {
          effects.push("healthy");
        },
      };
      await environment.runFrame();
      await environment.runFrame();
      expect(effects).toEqual(["healthy", "healthy"]);
      expect(failed.failure).toEqual({ error, source });
      expect(reported).toEqual([error]);
    } finally {
      environment.cleanup();
    }
  });
}

/** Bounds scheduler regressions without settling the abandoned task to make the assertion pass. */
async function expectFrameCompletes(frame: Promise<void>): Promise<void> {
  let deadline: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      frame,
      new Promise<never>((_resolve, reject) => {
        deadline = setTimeout(
          () => reject(new Error("A retired engine still blocks the frame")),
          1000,
        );
      }),
    ]);
  } finally {
    clearTimeout(deadline);
  }
}

for (const settlement of ["resolve", "reject"] as const) {
  test(`retirement releases pending stage work before its late ${settlement}`, async () => {
    const environment = createEngineEnvironment();
    const task = Promise.withResolvers<void>();
    let frame: Promise<void> | undefined;
    try {
      const failed = environment.createEngine();
      const healthy = environment.createEngine();
      let started = false;
      let healthyReads = 0;
      let retiredWrites = 0;
      let ticks = 0;
      healthy.frameController.callbacks.healthProbe = {
        callback: () => {
          ticks++;
        },
      };
      const object = new BaseObject(failed);
      object.hydrate();
      object.schedule(
        () => {
          started = true;
          return task.promise;
        },
        { stage: "READ_1" },
      );
      object.schedule(
        () => {
          retiredWrites++;
        },
        { stage: "WRITE_1" },
      );
      const healthyWork = new BaseObject(healthy);
      healthyWork.hydrate();
      healthyWork.schedule(
        () => {
          healthyReads++;
        },
        { stage: "READ_1" },
      );
      frame = environment.runFrame();
      const error = new Error("input failed during pending stage");
      try {
        expect(started).toBe(true);
        failed.event.global.keyDown = () => {
          throw error;
        };
        failed.containerElement!.dispatchEvent(
          new environment.dom.window.KeyboardEvent("keydown", {
            bubbles: true,
          }),
        );
        await expectFrameCompletes(frame);
        expect(failed.failure).toEqual({ error, source: "input" });
        expect(failed.global).toBeNull();
        expect(failed.containerElement!.textContent).toBe("Aw, Snap (Engine)");
        expect(healthyReads).toBe(1);
        await environment.runFrame();
        expect(ticks).toBe(2);
        expect(retiredWrites).toBe(0);
      } finally {
        if (settlement === "resolve") task.resolve();
        else task.reject(new Error("late rejection from abandoned work"));
        await frame;
      }
      await environment.runFrame();
      expect(retiredWrites).toBe(0);
      expect(reported).toEqual([error]);
    } finally {
      task.resolve();
      if (frame) await frame;
      environment.cleanup();
    }
  });
}

for (const { name, value: cleanupError } of [
  { name: "null-prototype", value: Object.create(null) },
  {
    name: "throwing coercion",
    value: {
      [Symbol.toPrimitive]() {
        throw new Error("coercion failed");
      },
    },
  },
]) {
  test(`${name} cleanup errors cannot interrupt retirement or healthy work`, async () => {
    const environment = createEngineEnvironment();
    class BrokenResource extends ElementObject {
      /** Models an integration throwing an arbitrary value during cleanup. */
      protected override destroyResources(): void {
        throw cleanupError;
      }
    }
    try {
      const failed = environment.createEngine();
      const healthy = environment.createEngine();
      const remaining = new ElementObject(failed);
      remaining.hydrate();
      remaining.element = environment.document.createElement("div");
      remaining.hydrate();
      const broken = new BrokenResource(failed);
      broken.hydrate();
      let reads = 0;
      const healthyWork = new BaseObject(healthy);
      healthyWork.hydrate();
      healthyWork.schedule(
        () => {
          reads++;
        },
        { stage: "READ_1" },
      );
      const error = new Error("original failure");
      const failedWork = new BaseObject(failed);
      failedWork.hydrate();
      failedWork.schedule(
        () => {
          throw error;
        },
        { stage: "READ_1" },
      );
      await environment.runFrame();
      expect(failed.failure?.error).toBe(error);
      expect(failed.global).toBeNull();
      expect(remaining.element).toBeNull();
      expect(failed.containerElement!.textContent).toBe("Aw, Snap (Engine)");
      expect(reads).toBe(1);
      expect(
        reported.filter((diagnostic) => diagnostic === error),
      ).toHaveLength(1);
      expect(reported).toHaveLength(2);
      expect(
        reported.find((diagnostic) => diagnostic !== error),
      ).toBeInstanceOf(Error);
      await environment.runFrame();
    } finally {
      environment.cleanup();
    }
  });
}

test("throwing diagnostic channels cannot interrupt retirement", async () => {
  const environment = createEngineEnvironment();
  const originalLogger = console.error;
  class BrokenResource extends ElementObject {
    /** Exercises secondary cleanup reporting while both diagnostic channels are broken. */
    protected override destroyResources(): void {
      throw new Error("cleanup failed");
    }
  }
  Object.defineProperty(globalThis, "reportError", {
    configurable: true,
    value: () => {
      throw new Error("reporter failed");
    },
  });
  console.error = () => {
    throw new Error("logger failed");
  };
  try {
    const failed = environment.createEngine();
    const healthy = environment.createEngine();
    const remaining = new ElementObject(failed);
    remaining.hydrate();
    remaining.element = environment.document.createElement("div");
    remaining.hydrate();
    new BrokenResource(failed);
    let reads = 0;
    const healthyWork = new BaseObject(healthy);
    healthyWork.hydrate();
    healthyWork.schedule(
      () => {
        reads++;
      },
      { stage: "READ_1" },
    );
    const error = new Error("original failure");
    const failedWork = new BaseObject(failed);
    failedWork.hydrate();
    failedWork.schedule(
      () => {
        throw error;
      },
      { stage: "READ_1" },
    );
    await environment.runFrame();
    expect(failed.failure?.error).toBe(error);
    expect(failed.global).toBeNull();
    expect(remaining.element).toBeNull();
    expect(failed.containerElement!.textContent).toBe("Aw, Snap (Engine)");
    expect(reads).toBe(1);
    await environment.runFrame();
  } finally {
    console.error = originalLogger;
    environment.cleanup();
  }
});

test("normal destruction releases a pending stage before the task settles", async () => {
  const environment = createEngineEnvironment();
  const task = Promise.withResolvers<void>();
  let frame: Promise<void> | undefined;
  try {
    const engine = environment.createEngine();
    const healthy = environment.createEngine();
    let started = false;
    let reads = 0;
    const pendingWork = new BaseObject(engine);
    pendingWork.hydrate();
    pendingWork.schedule(
      () => {
        started = true;
        return task.promise;
      },
      { stage: "READ_1" },
    );
    const healthyWork = new BaseObject(healthy);
    healthyWork.hydrate();
    healthyWork.schedule(
      () => {
        reads++;
      },
      { stage: "READ_1" },
    );
    frame = environment.runFrame();
    expect(started).toBe(true);
    engine.destroy();
    await expectFrameCompletes(frame);
    expect(reads).toBe(1);
    const replacement = environment.createEngine();
    let ticks = 0;
    replacement.frameController.callbacks.healthProbe = {
      callback: () => {
        ticks++;
      },
    };
    await environment.runFrame();
    expect(ticks).toBe(1);
    expect(reported).toEqual([]);
  } finally {
    task.resolve();
    if (frame) await frame;
    environment.cleanup();
  }
});

test("a task that destroys its engine before returning a rejection cannot strand the frame", async () => {
  const environment = createEngineEnvironment();
  try {
    const engine = environment.createEngine();
    const healthy = environment.createEngine();
    let reads = 0;
    const selfDestroyingWork = new BaseObject(engine);
    selfDestroyingWork.hydrate();
    selfDestroyingWork.schedule(
      () => {
        engine.destroy();
        return Promise.reject(new Error("late rejection after destruction"));
      },
      { stage: "READ_1" },
    );
    const healthyWork = new BaseObject(healthy);
    healthyWork.hydrate();
    healthyWork.schedule(
      () => {
        reads++;
      },
      { stage: "READ_1" },
    );
    await expectFrameCompletes(environment.runFrame());
    expect(reads).toBe(1);
    expect(engine.failure).toBeNull();
    expect(reported).toEqual([]);
  } finally {
    environment.cleanup();
  }
});
