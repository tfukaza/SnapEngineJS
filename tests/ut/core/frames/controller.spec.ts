import { expect, test } from "bun:test";
import type {
  FrameCallback,
  FrameController,
  FrameInfo,
} from "@snap-engine/core";
import { BaseObject } from "@snap-engine/core";
import { createEngineEnvironment as createFrameHarness } from "../../_support/engine";

test("frame controllers run before every engine READ_1 with the shared rAF timestamp", async () => {
  const harness = createFrameHarness();
  try {
    const firstEngine = harness.createEngine();
    const secondEngine = harness.createEngine();
    const firstObject = new BaseObject(firstEngine);
    firstObject.hydrate();
    const secondObject = new BaseObject(secondEngine);
    secondObject.hydrate();
    const order: string[] = [];
    const timestamps: number[] = [];
    const frames: FrameInfo[] = [];

    firstEngine.frameController.callbacks.scheduleReads = {
      callback: (frame) => {
        order.push(`frame:first:${firstEngine.global?.currentStage}`);
        timestamps.push(frame.timestamp);
        frames.push(frame);
        firstObject.schedule(
          () => {
            order.push("read:first");
          },
          {
            stage: "READ_1",
          },
        );
      },
    };
    secondEngine.frameController.callbacks.scheduleReads = {
      callback: (frame) => {
        order.push(`frame:second:${secondEngine.global?.currentStage}`);
        timestamps.push(frame.timestamp);
        frames.push(frame);
        secondObject.schedule(
          () => {
            order.push("read:second");
          },
          {
            stage: "READ_1",
          },
        );
      },
    };

    await harness.runFrame(417.25);

    expect(order).toEqual([
      "frame:first:IDLE",
      "frame:second:IDLE",
      "read:first",
      "read:second",
    ]);
    expect(timestamps).toEqual([417.25, 417.25]);
    expect(frames[0]).toBe(frames[1]);
    expect(Object.isFrozen(frames[0])).toBe(true);
  } finally {
    harness.cleanup();
  }
});

test("frame subscriptions are ordered, snapshotted, and abortable", async () => {
  const harness = createFrameHarness();
  try {
    const engine = harness.createEngine();
    const frameController: FrameController = engine.frameController;
    const calls: string[] = [];
    let addedLateSubscriber = false;
    const first: FrameCallback = ({ timestamp }: FrameInfo) => {
      calls.push(`first:${timestamp}`);
      if (!addedLateSubscriber) {
        addedLateSubscriber = true;
        frameController.callbacks.removed = null;
        frameController.callbacks.late = {
          callback: ({ timestamp }) => {
            calls.push(`late:${timestamp}`);
          },
        };
      }
    };
    frameController.callbacks.first = { callback: first };
    const aborted = new AbortController();
    frameController.callbacks.aborted = {
      callback: () => {
        calls.push("aborted");
      },
      signal: aborted.signal,
    };
    aborted.abort();
    frameController.callbacks.second = {
      callback: ({ timestamp }) => {
        calls.push(`second:${timestamp}`);
      },
    };
    frameController.callbacks.removed = {
      callback: () => {
        calls.push("removed");
      },
    };
    await harness.runFrame(10);
    expect(calls).toEqual(["first:10", "second:10"]);
    await harness.runFrame(26);
    expect(calls).toEqual([
      "first:10",
      "second:10",
      "first:26",
      "second:26",
      "late:26",
    ]);
  } finally {
    harness.cleanup();
  }
});

test("engine destruction aborts frame work before input teardown", async () => {
  const harness = createFrameHarness();
  try {
    const engine = harness.createEngine();
    const lifecycle: string[] = [];
    engine.frameController.signal.addEventListener("abort", () => {
      lifecycle.push("frame-abort");
    });
    const destroyInput = engine.input.destroy.bind(engine.input);
    engine.input.destroy = () => {
      lifecycle.push("input-destroy");
      destroyInput();
    };

    engine.destroy();

    expect(engine.frameController.signal.aborted).toBe(true);
    expect(lifecycle).toEqual(["frame-abort", "input-destroy"]);
    engine.frameController.callbacks.late = {
      callback: () => {
        lifecycle.push("late-frame");
      },
    };
    const survivor = harness.createEngine();
    survivor.frameController.callbacks.healthProbe = {
      callback: () => {
        lifecycle.push("healthy");
      },
    };
    await harness.runFrame();
    expect(lifecycle).toEqual(["frame-abort", "input-destroy", "healthy"]);
  } finally {
    harness.cleanup();
  }
});

test("replacing a named frame callback releases the old abort lifetime", async () => {
  const harness = createFrameHarness();
  try {
    const engine = harness.createEngine();
    const callbacks = engine.frameController.callbacks;
    const oldLifetime = new AbortController();
    const currentLifetime = new AbortController();
    const calls: string[] = [];
    callbacks.animation = {
      callback: () => {
        calls.push("old");
      },
      signal: oldLifetime.signal,
    };
    callbacks.animation = {
      callback: () => {
        calls.push("current");
      },
      signal: currentLifetime.signal,
    };
    callbacks.independent = {
      callback: () => {
        calls.push("independent");
      },
    };
    oldLifetime.abort();
    await harness.runFrame();
    expect(calls).toEqual(["current", "independent"]);
    currentLifetime.abort();
    await harness.runFrame();
    expect(calls).toEqual(["current", "independent", "independent"]);
    callbacks.independent = null;
    await harness.runFrame();
    expect(calls).toEqual(["current", "independent", "independent"]);
  } finally {
    harness.cleanup();
  }
});

test("a replacement installed during a frame waits for the next snapshot", async () => {
  const harness = createFrameHarness();
  try {
    const callbacks = harness.createEngine().frameController.callbacks;
    const calls: string[] = [];
    callbacks.first = {
      callback: () => {
        calls.push("first");
        callbacks.first = null;
        callbacks.later = {
          callback: () => {
            calls.push("replacement");
          },
        };
      },
    };
    callbacks.later = {
      callback: () => {
        calls.push("obsolete");
      },
    };
    await harness.runFrame();
    expect(calls).toEqual(["first"]);
    await harness.runFrame();
    expect(calls).toEqual(["first", "replacement"]);
  } finally {
    harness.cleanup();
  }
});

test("frame entries capture callback and signal values when assigned", async () => {
  const harness = createFrameHarness();
  try {
    const callbacks = harness.createEngine().frameController.callbacks;
    const originalLifetime = new AbortController();
    const unrelatedLifetime = new AbortController();
    const calls: string[] = [];
    const entry = {
      callback: () => {
        calls.push("original");
      },
      signal: originalLifetime.signal,
    };
    callbacks.animation = entry;
    entry.callback = () => {
      calls.push("mutated");
    };
    entry.signal = unrelatedLifetime.signal;
    await harness.runFrame();
    expect(calls).toEqual(["original"]);
    unrelatedLifetime.abort();
    await harness.runFrame();
    expect(calls).toEqual(["original", "original"]);
    originalLifetime.abort();
    await harness.runFrame();
    expect(calls).toEqual(["original", "original"]);
  } finally {
    harness.cleanup();
  }
});
