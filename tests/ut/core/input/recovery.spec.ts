import { drag } from "@snap-engine/core/gestures";
import { expect, test } from "bun:test";
import { ElementObject } from "../../../../src/object";
import {
  createInputHarness,
  pointerEvent,
  trackPointerCapture,
} from "../_support/input";

test("pointercancel emits one cancelled terminal sequence", () => {
  const harness = createInputHarness("<div id='owner'></div>");
  harness.input.use(drag());
  const ownerElement =
    harness.dom.window.document.querySelector<HTMLElement>("#owner");
  if (!ownerElement) throw new Error("Missing owner element");
  const { captures, releases } = trackPointerCapture([ownerElement]);

  try {
    const owner = new ElementObject(harness.engine);
    owner.hydrate();
    harness.input.registerObjectElement(owner, ownerElement);
    const terminal: string[] = [];
    owner.event.input.pointerUp = ({ event, cancelled }) => {
      terminal.push(`up:${event.type}:${cancelled}`);
    };
    owner.event.input.dragEnd = ({ event, cancelled }) => {
      terminal.push(`drag:${event.type}:${cancelled}`);
    };

    ownerElement.dispatchEvent(
      pointerEvent(harness.dom.window, "pointerdown", {
        x: 0,
        y: 0,
        buttons: 1,
        pointerId: 1,
      }),
    );
    expect(captures.size).toBe(0);
    ownerElement.dispatchEvent(
      pointerEvent(harness.dom.window, "pointermove", {
        x: 10,
        y: 0,
        buttons: 1,
        pointerId: 1,
      }),
    );
    expect(captures.get(1)).toBe(ownerElement);
    harness.dom.window.document.dispatchEvent(
      pointerEvent(harness.dom.window, "pointercancel", {
        x: 10,
        y: 0,
        buttons: 0,
        pointerId: 1,
      }),
    );
    harness.dom.window.document.dispatchEvent(
      pointerEvent(harness.dom.window, "pointerup", {
        x: 10,
        y: 0,
        buttons: 0,
        pointerId: 1,
      }),
    );

    expect(terminal).toEqual([
      "up:pointercancel:true",
      "drag:pointercancel:true",
    ]);
    expect(captures.size).toBe(0);
    expect(releases).toEqual([1]);
  } finally {
    harness.cleanup();
  }
});

test("owner unregistration finalizes and releases capture once", () => {
  const harness = createInputHarness("<div id='owner'></div>");
  harness.input.use(drag());
  const ownerElement =
    harness.dom.window.document.querySelector<HTMLElement>("#owner");
  if (!ownerElement) throw new Error("Missing owner element");
  const { captures, releases } = trackPointerCapture([ownerElement]);

  try {
    const owner = new ElementObject(harness.engine);
    owner.hydrate();
    harness.input.registerObjectElement(owner, ownerElement);
    const terminal: string[] = [];
    owner.event.input.pointerUp = ({ event, cancelled }) => {
      terminal.push(`up:${event.type}:${cancelled}`);
    };
    owner.event.input.dragEnd = ({ event, cancelled }) => {
      terminal.push(`drag:${event.type}:${cancelled}`);
    };

    ownerElement.dispatchEvent(
      pointerEvent(harness.dom.window, "pointerdown", {
        x: 0,
        y: 0,
        buttons: 1,
        pointerId: 2,
      }),
    );
    ownerElement.dispatchEvent(
      pointerEvent(harness.dom.window, "pointermove", {
        x: 10,
        y: 0,
        buttons: 1,
        pointerId: 2,
      }),
    );
    harness.input.unregisterObjectElement(owner);
    harness.input.unregisterObjectElement(owner);

    expect(terminal).toEqual(["up:pointermove:true", "drag:pointermove:true"]);
    expect(captures.size).toBe(0);
    expect(releases).toEqual([2]);
  } finally {
    harness.cleanup();
  }
});

test("engine teardown releases capture without terminal callbacks", () => {
  const harness = createInputHarness("<div id='owner'></div>");
  harness.input.use(drag());
  const ownerElement =
    harness.dom.window.document.querySelector<HTMLElement>("#owner");
  if (!ownerElement) throw new Error("Missing owner element");
  const { captures, releases } = trackPointerCapture([ownerElement]);

  try {
    const owner = new ElementObject(harness.engine);
    owner.hydrate();
    harness.input.registerObjectElement(owner, ownerElement);
    const terminal: string[] = [];
    owner.event.input.pointerUp = () => terminal.push("up");
    owner.event.input.dragEnd = () => terminal.push("drag");

    ownerElement.dispatchEvent(
      pointerEvent(harness.dom.window, "pointerdown", {
        x: 0,
        y: 0,
        buttons: 1,
        pointerId: 3,
      }),
    );
    ownerElement.dispatchEvent(
      pointerEvent(harness.dom.window, "pointermove", {
        x: 10,
        y: 0,
        buttons: 1,
        pointerId: 3,
      }),
    );
    harness.input.destroy();

    expect(terminal).toEqual([]);
    expect(captures.size).toBe(0);
    expect(releases).toEqual([3]);
  } finally {
    harness.cleanup();
  }
});

test("drag limit cancels the oldest active pointer", () => {
  const harness = createInputHarness(
    "<div id='first'></div><div id='second'></div>",
  );
  harness.input.use(drag({ maxSimultaneousDrags: 1 }));
  const firstElement =
    harness.dom.window.document.querySelector<HTMLElement>("#first");
  const secondElement =
    harness.dom.window.document.querySelector<HTMLElement>("#second");
  if (!firstElement || !secondElement) {
    throw new Error("Missing drag elements");
  }
  trackPointerCapture([firstElement, secondElement]);

  try {
    const first = new ElementObject(harness.engine);
    first.hydrate();
    const second = new ElementObject(harness.engine);
    second.hydrate();
    harness.input.registerObjectElement(first, firstElement);
    harness.input.registerObjectElement(second, secondElement);
    const ended: string[] = [];
    first.event.input.dragEnd = ({ pointerId, cancelled }) => {
      ended.push(`first:${pointerId}:${cancelled}`);
    };
    second.event.input.dragEnd = ({ pointerId, cancelled }) => {
      ended.push(`second:${pointerId}:${cancelled}`);
    };

    firstElement.dispatchEvent(
      pointerEvent(harness.dom.window, "pointerdown", {
        x: 0,
        y: 0,
        buttons: 1,
        pointerId: 1,
        timestamp: 1,
      }),
    );
    firstElement.dispatchEvent(
      pointerEvent(harness.dom.window, "pointermove", {
        x: 10,
        y: 0,
        buttons: 1,
        pointerId: 1,
      }),
    );
    secondElement.dispatchEvent(
      pointerEvent(harness.dom.window, "pointerdown", {
        x: 20,
        y: 0,
        buttons: 1,
        pointerId: 2,
        timestamp: 2,
      }),
    );
    secondElement.dispatchEvent(
      pointerEvent(harness.dom.window, "pointermove", {
        x: 30,
        y: 0,
        buttons: 1,
        pointerId: 2,
      }),
    );

    expect(ended).toEqual(["first:1:true"]);

    harness.dom.window.document.dispatchEvent(
      pointerEvent(harness.dom.window, "pointerup", {
        x: 30,
        y: 0,
        buttons: 0,
        pointerId: 2,
      }),
    );
    expect(ended).toEqual(["first:1:true", "second:2:false"]);
  } finally {
    harness.cleanup();
  }
});

test("a throwing dragEnd handler retires the engine and releases the pointer claim", () => {
  const harness = createInputHarness("");
  harness.input.use(drag());
  const { container, dom, engine, input } = harness;
  const { captures, releases } = trackPointerCapture([container]);

  // The engine reports consumer errors through globalThis.reportError; capture
  // it so a deliberately thrown error doesn't fail the run.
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
    const owner = new ElementObject(engine);
    owner.hydrate();
    input.registerObjectElement(owner, container);

    owner.event.input.pointerDown = ({ event }) => {
      // Same shape as a resize gesture: claim from the first pointer event.
      input.claimPointer(event.pointerId);
    };
    owner.event.input.dragEnd = () => {
      throw new Error("consumer dragEnd failure");
    };

    container.dispatchEvent(
      pointerEvent(dom.window, "pointerdown", {
        x: 10,
        y: 10,
        buttons: 1,
        pointerId: 7,
      }),
    );
    container.dispatchEvent(
      pointerEvent(dom.window, "pointermove", {
        x: 40,
        y: 10,
        buttons: 1,
        pointerId: 7,
      }),
    );
    dom.window.document.dispatchEvent(
      pointerEvent(dom.window, "pointerup", {
        x: 40,
        y: 10,
        buttons: 0,
        pointerId: 7,
      }),
    );

    expect(reported).toHaveLength(1);

    expect(engine.failure?.source).toBe("input");
    expect(engine.hydrated).toBe(false);
    expect(engine.frameController.signal.aborted).toBe(true);
    expect(captures.size).toBe(0);
    expect(releases).toContain(7);
    expect(() => engine.destroy()).not.toThrow();
  } finally {
    if (previousReportError) {
      Object.defineProperty(globalThis, "reportError", previousReportError);
    } else {
      delete (globalThis as Record<string, unknown>).reportError;
    }
    harness.cleanup();
  }
});
