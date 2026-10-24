import { expect, test } from "bun:test";
import { ElementObject } from "../../../../src/object";
import {
  createInputHarness,
  pointerEvent,
  trackPointerCapture,
} from "../_support/input";

test("pointercancel emits one cancelled terminal sequence", () => {
  const harness = createInputHarness("<div id='owner'></div>");
  const ownerElement =
    harness.dom.window.document.querySelector<HTMLElement>("#owner");
  if (!ownerElement) throw new Error("Missing owner element");
  const { captures, releases } = trackPointerCapture([ownerElement]);

  try {
    const owner = new ElementObject(harness.engine);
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
  const ownerElement =
    harness.dom.window.document.querySelector<HTMLElement>("#owner");
  if (!ownerElement) throw new Error("Missing owner element");
  const { captures, releases } = trackPointerCapture([ownerElement]);

  try {
    const owner = new ElementObject(harness.engine);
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
  const ownerElement =
    harness.dom.window.document.querySelector<HTMLElement>("#owner");
  if (!ownerElement) throw new Error("Missing owner element");
  const { captures, releases } = trackPointerCapture([ownerElement]);

  try {
    const owner = new ElementObject(harness.engine);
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
    { maxSimultaneousDrags: 1 },
  );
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
    const second = new ElementObject(harness.engine);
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

// A consumer handler that throws must not unwind the input dispatch. The
// pointer record deleted at the end of #finishPointer is what releases the
// pointer's claim, and a claim that outlives its gesture suppresses every
// later global pointerMove for that pointer id — which is how a throwing
// dragEnd once left the resize cursor stuck until the next click.
test("a throwing dragEnd handler does not strand the pointer's claim", () => {
  const harness = createInputHarness("");
  const { container, dom, engine, input } = harness;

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

    // The claim died with the gesture, so hover-style global dispatch resumes.
    // This is the channel ResizeHoverController listens on to recompute the
    // cursor, so a leaked claim is exactly what pins it.
    const globalMoves: number[] = [];
    input.subscribeGlobalCursorEvent(
      "pointerMove",
      "test-hover",
      () => {
        globalMoves.push(1);
      },
      engine,
    );
    container.dispatchEvent(
      pointerEvent(dom.window, "pointermove", {
        x: 55,
        y: 22,
        buttons: 0,
        pointerId: 7,
      }),
    );

    expect(globalMoves).toHaveLength(1);
  } finally {
    if (previousReportError) {
      Object.defineProperty(globalThis, "reportError", previousReportError);
    } else {
      delete (globalThis as Record<string, unknown>).reportError;
    }
    harness.cleanup();
  }
});
