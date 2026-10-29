import { beforeEach, afterEach, expect } from "bun:test";
import { Engine, GlobalManager } from "@snap-engine/core";
import { JSDOM } from "jsdom";

const environments = new WeakMap<GlobalManager, EngineEnvironment>();

function assertAttached(
  engine: Engine,
): asserts engine is Engine & { global: GlobalManager } {
  if (!engine.global)
    throw new Error("A newly constructed engine must have a GlobalManager");
}

// Control the browser clock, while running the real engine and render stages.
export function createEngineEnvironment(markup = "") {
  const dom = new JSDOM(`<!doctype html><html><body>${markup}</body></html>`);
  const descriptors = new Map<string, PropertyDescriptor | undefined>();
  class ResizeObserverStub {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  const values = {
    window: dom.window,
    document: dom.window.document,
    HTMLElement: dom.window.HTMLElement,
    Element: dom.window.Element,
    Node: dom.window.Node,
    DOMRect: dom.window.DOMRect,
    AbortController: dom.window.AbortController,
    MutationObserver: dom.window.MutationObserver,
    ResizeObserver: ResizeObserverStub,
  };
  for (const [key, value] of Object.entries(values)) {
    descriptors.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value,
    });
  }

  let nextFrameId = 0;
  let timestamp = 0;
  const frames = new Map<number, FrameRequestCallback>();
  dom.window.requestAnimationFrame = (callback) => {
    const id = ++nextFrameId;
    frames.set(id, callback);
    return id;
  };
  dom.window.cancelAnimationFrame = (id) => {
    frames.delete(id);
  };
  GlobalManager.resetInstance();
  const global = GlobalManager.getInstance();
  const engines: Engine[] = [];
  const environment = {
    dom,
    document: dom.window.document,
    global,
    createEngine() {
      const engine = new Engine();
      const container = dom.window.document.createElement("div");
      dom.window.document.body.appendChild(container);
      engine.assignDom(container);
      engine.hydrate();
      assertAttached(engine);
      engines.push(engine);
      return engine;
    },
    async runFrame(frameTimestamp = timestamp + 16, continues?: boolean) {
      const entry = frames.entries().next().value;
      if (!entry) throw new Error("No engine frame is scheduled");
      frames.delete(entry[0]);
      timestamp = frameTimestamp;
      await entry[1](timestamp);
      const shouldContinue =
        continues ?? engines.some((engine) => engine.hydrated);
      expect(frames.size, "scheduled frame count after completion").toBe(
        shouldContinue ? 1 : 0,
      );
    },
    cleanup() {
      for (const engine of engines.reverse()) {
        if (!engine.frameController.signal.aborted) engine.destroy();
      }
      frames.clear();
      environments.delete(global);
      GlobalManager.resetInstance();
      for (const [key, descriptor] of descriptors) {
        if (descriptor) Object.defineProperty(globalThis, key, descriptor);
        else Reflect.deleteProperty(globalThis, key);
      }
      dom.window.close();
    },
  };
  environments.set(global, environment);
  return environment;
}

export type EngineEnvironment = ReturnType<typeof createEngineEnvironment>;

export async function drainFrames(
  global: GlobalManager,
  maximumFrames = 6,
  reportedErrors?: unknown[],
) {
  const environment = environments.get(global);
  if (!environment) throw new Error("Expected a managed engine environment");
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "reportError");
  if (reportedErrors) {
    Object.defineProperty(globalThis, "reportError", {
      configurable: true,
      value: (error: unknown) => reportedErrors.push(error),
    });
  }
  try {
    for (let frame = 0; frame < maximumFrames; frame++) {
      if (Object.values(global.frameTaskQueues).every((stage) => stage.size === 0))
        return;
      await environment.runFrame();
    }
    expect(
      Object.values(global.frameTaskQueues).every((stage) => stage.size === 0),
      `engine settled within ${maximumFrames} frames`,
    ).toBe(true);
  } finally {
    if (reportedErrors) {
      if (descriptor)
        Object.defineProperty(globalThis, "reportError", descriptor);
      else Reflect.deleteProperty(globalThis, "reportError");
    }
  }
}

// Existing feature builders can create several engines inside one test while
// the fixture owns their lifetime, including when an assertion throws.
let activeEnvironment: EngineEnvironment | undefined;
export function testEnvironment(): EngineEnvironment {
  if (!activeEnvironment)
    throw new Error("Call useEngineEnvironment() in the test suite");
  return activeEnvironment;
}

/** Installs per-test DOM and engine ownership for the calling suite. */
export function useEngineEnvironment(): void {
  beforeEach(() => {
    activeEnvironment = createEngineEnvironment();
  });
  afterEach(() => {
    const environment = activeEnvironment;
    activeEnvironment = undefined;
    environment?.cleanup();
  });
}
