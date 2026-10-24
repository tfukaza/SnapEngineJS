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
    const secondObject = new BaseObject(secondEngine);
    const order: string[] = [];
    const timestamps: number[] = [];
    const frames: FrameInfo[] = [];

    firstEngine.frameController.subscribe((frame) => {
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
    });
    secondEngine.frameController.subscribe((frame) => {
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
    });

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

test("frame subscriptions are ordered, snapshotted, abortable, and error-isolated", async () => {
  const harness = createFrameHarness();
  const reported: unknown[] = [];
  const previousReportError = Object.getOwnPropertyDescriptor(
    globalThis,
    "reportError",
  );
  Object.defineProperty(globalThis, "reportError", {
    configurable: true,
    writable: true,
    value: (error: unknown) => reported.push(error),
  });

  try {
    const engine = harness.createEngine();
    const frameController: FrameController = engine.frameController;
    const calls: string[] = [];
    let addedLateSubscriber = false;
    let unsubscribeRemovedSubscriber = () => {};
    const first: FrameCallback = ({ timestamp }: FrameInfo) => {
      calls.push(`first:${timestamp}`);
      if (!addedLateSubscriber) {
        addedLateSubscriber = true;
        unsubscribeRemovedSubscriber();
        frameController.subscribe(({ timestamp }) => {
          calls.push(`late:${timestamp}`);
        });
        throw new Error("frame callback failed");
      }
    };
    frameController.subscribe(first);
    frameController.subscribe(async ({ timestamp }) => {
      calls.push(`async:${timestamp}`);
      if (timestamp === 10) throw new Error("async frame callback failed");
    });

    const abortedSubscription = new AbortController();
    frameController.subscribe(
      ({ timestamp }) => calls.push(`aborted:${timestamp}`),
      { signal: abortedSubscription.signal },
    );
    abortedSubscription.abort();

    frameController.subscribe(({ timestamp }) => {
      calls.push(`second:${timestamp}`);
    });
    unsubscribeRemovedSubscriber = frameController.subscribe(
      ({ timestamp }) => {
        calls.push(`removed:${timestamp}`);
      },
    );

    await harness.runFrame(10);
    await Promise.resolve();
    expect(reported.length).toBe(2);
    expect(calls).toEqual(["first:10", "async:10", "second:10"]);

    await harness.runFrame(26);
    expect(calls).toEqual([
      "first:10",
      "async:10",
      "second:10",
      "first:26",
      "async:26",
      "second:26",
      "late:26",
    ]);
  } finally {
    if (previousReportError) {
      Object.defineProperty(globalThis, "reportError", previousReportError);
    } else {
      delete (globalThis as Record<string, unknown>).reportError;
    }
    harness.cleanup();
  }
});

test("engine destruction aborts frame work before input teardown", () => {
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
    const unsubscribe = engine.frameController.subscribe(() => {
      lifecycle.push("late-frame");
    });
    unsubscribe();
  } finally {
    harness.cleanup();
  }
});
