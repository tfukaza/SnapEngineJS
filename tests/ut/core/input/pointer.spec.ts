import { drag } from "@snap-engine/core/gestures";
import { expect, test } from "bun:test";
import { InputControl } from "../../../../src/input";
import { BaseObject, ElementObject } from "../../../../src/object";
import { createEngineEnvironment } from "../../_support/engine";
import {
  createInputHarness,
  pointerEvent,
  trackPointerCapture,
} from "../_support/input";

test("ignores sub-threshold pointer jitter before starting a drag", () => {
  const harness = createInputHarness("<div id='owner'></div>");
  harness.input.use(drag());
  const ownerElement =
    harness.dom.window.document.querySelector<HTMLElement>("#owner");
  if (!ownerElement) throw new Error("Missing owner element");
  const { captures } = trackPointerCapture([ownerElement]);

  try {
    const owner = new ElementObject(harness.engine);
    owner.hydrate();
    harness.input.registerObjectElement(owner, ownerElement);
    const received: string[] = [];
    owner.event.input.dragStart = () => received.push("start");
    owner.event.input.drag = () => received.push("drag");
    owner.event.input.dragEnd = () => received.push("end");

    ownerElement.dispatchEvent(
      pointerEvent(harness.dom.window, "pointerdown", {
        x: 10,
        y: 10,
        buttons: 1,
        pointerId: 1,
      }),
    );
    ownerElement.dispatchEvent(
      pointerEvent(harness.dom.window, "pointermove", {
        x: 11,
        y: 11,
        buttons: 1,
        pointerId: 1,
      }),
    );
    harness.dom.window.document.dispatchEvent(
      pointerEvent(harness.dom.window, "pointerup", {
        x: 11,
        y: 11,
        buttons: 0,
        pointerId: 1,
      }),
    );

    expect(received).toEqual([]);
    expect(captures.size).toBe(0);

    ownerElement.dispatchEvent(
      pointerEvent(harness.dom.window, "pointerdown", {
        x: 10,
        y: 10,
        buttons: 1,
        pointerId: 2,
      }),
    );
    ownerElement.dispatchEvent(
      pointerEvent(harness.dom.window, "pointermove", {
        x: 13,
        y: 10,
        buttons: 1,
        pointerId: 2,
      }),
    );
    harness.dom.window.document.dispatchEvent(
      pointerEvent(harness.dom.window, "pointerup", {
        x: 13,
        y: 10,
        buttons: 0,
        pointerId: 2,
      }),
    );

    expect(received).toEqual(["start", "drag", "end"]);
    expect(captures.size).toBe(0);
  } finally {
    harness.cleanup();
  }
});

test("dragStart handoff transfers capture and later delivery to a DOM-backed object", () => {
  const environment = createEngineEnvironment(
    "<div id='engine'><div id='source'></div><div id='destination'></div></div>",
  );
  const { dom } = environment;
  const container = dom.window.document.querySelector<HTMLElement>("#engine");
  const sourceElement =
    dom.window.document.querySelector<HTMLElement>("#source");
  const destinationElement =
    dom.window.document.querySelector<HTMLElement>("#destination");
  if (!container || !sourceElement || !destinationElement) {
    throw new Error("Missing test elements");
  }
  const captures = new Map<number, Element>();
  for (const element of [sourceElement, destinationElement]) {
    Object.defineProperties(element, {
      setPointerCapture: {
        value: (pointerId: number) => captures.set(pointerId, element),
      },
      hasPointerCapture: {
        value: (pointerId: number) => captures.get(pointerId) === element,
      },
      releasePointerCapture: {
        value: (pointerId: number) => {
          if (captures.get(pointerId) === element) captures.delete(pointerId);
        },
      },
    });
  }

  const engine = environment.createEngine();
  const global = environment.global;

  try {
    engine.input.destroy();
    const input = new InputControl(global, engine);
    engine.input = input;
    input.bindContainer(container);
    input.use(drag());

    const source = new ElementObject(engine);
    source.hydrate();
    const destination = new ElementObject(engine);
    destination.hydrate();
    input.registerObjectElement(source, sourceElement);
    input.registerObjectElement(destination, destinationElement);

    const received: string[] = [];
    source.event.input.dragStart = ({ objectId, handoffTo }) => {
      received.push(`start:${objectId}`);
      handoffTo(destination);
    };
    destination.event.input.drag = ({ objectId }) => {
      received.push(`drag:${objectId}`);
    };
    destination.event.input.pointerUp = ({ objectId, event, cancelled }) => {
      received.push(`up:${objectId}:${event.type}:${cancelled}`);
    };
    destination.event.input.dragEnd = ({ objectId, event, cancelled }) => {
      received.push(`end:${objectId}:${event.type}:${cancelled}`);
    };

    sourceElement.dispatchEvent(
      pointerEvent(dom.window, "pointerdown", {
        x: 10,
        y: 10,
        buttons: 1,
        pointerId: 7,
      }),
    );
    sourceElement.dispatchEvent(
      pointerEvent(dom.window, "pointermove", {
        x: 20,
        y: 10,
        buttons: 1,
        pointerId: 7,
      }),
    );
    dom.window.document.dispatchEvent(
      pointerEvent(dom.window, "pointerup", {
        x: 20,
        y: 10,
        buttons: 0,
        pointerId: 7,
      }),
    );

    expect(received).toEqual([
      `start:${source.id}`,
      `drag:${destination.id}`,
      `up:${destination.id}:pointerup:false`,
      `end:${destination.id}:pointerup:false`,
    ]);
    expect(captures.has(7)).toBe(false);

    received.length = 0;
    sourceElement.dispatchEvent(
      pointerEvent(dom.window, "pointerdown", {
        x: 10,
        y: 10,
        buttons: 1,
        pointerId: 8,
      }),
    );
    sourceElement.dispatchEvent(
      pointerEvent(dom.window, "pointermove", {
        x: 20,
        y: 10,
        buttons: 1,
        pointerId: 8,
      }),
    );
    captures.delete(8);
    destinationElement.dispatchEvent(
      pointerEvent(dom.window, "lostpointercapture", {
        x: 20,
        y: 10,
        buttons: 1,
        pointerId: 8,
      }),
    );
    dom.window.document.dispatchEvent(
      pointerEvent(dom.window, "pointerup", {
        x: 20,
        y: 10,
        buttons: 0,
        pointerId: 8,
      }),
    );
    expect(received).toEqual([
      `start:${source.id}`,
      `drag:${destination.id}`,
      `up:${destination.id}:pointerup:false`,
      `end:${destination.id}:pointerup:false`,
    ]);
    expect(captures.has(8)).toBe(false);

    received.length = 0;
    sourceElement.dispatchEvent(
      pointerEvent(dom.window, "pointerdown", {
        x: 10,
        y: 10,
        buttons: 1,
        pointerId: 9,
      }),
    );
    sourceElement.dispatchEvent(
      pointerEvent(dom.window, "pointermove", {
        x: 20,
        y: 10,
        buttons: 1,
        pointerId: 9,
      }),
    );
    captures.delete(9);
    destinationElement.dispatchEvent(
      pointerEvent(dom.window, "lostpointercapture", {
        x: 20,
        y: 10,
        buttons: 0,
        pointerId: 9,
      }),
    );
    expect(received).toEqual([`start:${source.id}`, `drag:${destination.id}`]);
    expect(captures.get(9)).toBe(destinationElement);
    dom.window.document.dispatchEvent(
      pointerEvent(dom.window, "pointerup", {
        x: 20,
        y: 10,
        buttons: 0,
        pointerId: 9,
      }),
    );
    expect(received).toEqual([
      `start:${source.id}`,
      `drag:${destination.id}`,
      `up:${destination.id}:pointerup:false`,
      `end:${destination.id}:pointerup:false`,
    ]);
    expect(captures.has(9)).toBe(false);
    input.destroy();
  } finally {
    environment.cleanup();
  }
});

test("untrusted NotFoundError uses logical capture through drag handoff", () => {
  const harness = createInputHarness(
    "<div id='source'></div><div id='destination'></div>",
  );
  harness.input.use(drag());
  const sourceElement =
    harness.dom.window.document.querySelector<HTMLElement>("#source");
  const destinationElement =
    harness.dom.window.document.querySelector<HTMLElement>("#destination");
  if (!sourceElement || !destinationElement) {
    throw new Error("Missing logical capture elements");
  }

  const captureAttempts: string[] = [];
  for (const element of [sourceElement, destinationElement]) {
    Object.defineProperties(element, {
      setPointerCapture: {
        value: (pointerId: number) => {
          captureAttempts.push(`${element.id}:${pointerId}`);
          const error = new Error("Synthetic pointer is not active");
          error.name = "NotFoundError";
          throw error;
        },
      },
      hasPointerCapture: {
        value: () => false,
      },
      releasePointerCapture: {
        value: () => {
          throw new Error("Logical capture must not attempt native release");
        },
      },
    });
  }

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
    const source = new ElementObject(harness.engine);
    source.hydrate();
    const destination = new ElementObject(harness.engine);
    destination.hydrate();
    harness.input.registerObjectElement(source, sourceElement);
    harness.input.registerObjectElement(destination, destinationElement);

    const received: string[] = [];
    source.event.input.dragStart = ({ handoffTo }) => {
      received.push("start:source");
      handoffTo(destination);
    };
    destination.event.input.pointerMove = ({ objectId }) => {
      received.push(`move:${objectId}`);
    };
    destination.event.input.drag = ({ objectId }) => {
      received.push(`drag:${objectId}`);
    };
    destination.event.input.dragEnd = ({ objectId, cancelled }) => {
      received.push(`end:${objectId}:${cancelled}`);
    };

    sourceElement.dispatchEvent(
      pointerEvent(harness.dom.window, "pointerdown", {
        x: 10,
        y: 10,
        buttons: 1,
        pointerId: 23,
      }),
    );
    sourceElement.dispatchEvent(
      pointerEvent(harness.dom.window, "pointermove", {
        x: 30,
        y: 10,
        buttons: 1,
        pointerId: 23,
      }),
    );
    harness.dom.window.document.dispatchEvent(
      pointerEvent(harness.dom.window, "pointermove", {
        x: 60,
        y: 20,
        buttons: 1,
        pointerId: 23,
      }),
    );
    harness.dom.window.document.dispatchEvent(
      pointerEvent(harness.dom.window, "pointerup", {
        x: 60,
        y: 20,
        buttons: 0,
        pointerId: 23,
      }),
    );

    expect(captureAttempts).toEqual(["source:23", "destination:23"]);
    expect(received).toEqual([
      "start:source",
      `drag:${destination.id}`,
      `move:${destination.id}`,
      `drag:${destination.id}`,
      `end:${destination.id}:false`,
    ]);
    expect(reported).toEqual([]);
  } finally {
    if (previousReportError) {
      Object.defineProperty(globalThis, "reportError", previousReportError);
    } else {
      delete (globalThis as Record<string, unknown>).reportError;
    }
    harness.cleanup();
  }
});

test("failed drag handoff capture leaves the original pointer stream active", () => {
  const harness = createInputHarness(
    "<div id='source'></div><div id='destination'></div>",
  );
  harness.input.use(drag());
  const sourceElement =
    harness.dom.window.document.querySelector<HTMLElement>("#source");
  const destinationElement =
    harness.dom.window.document.querySelector<HTMLElement>("#destination");
  if (!sourceElement || !destinationElement) {
    throw new Error("Missing handoff failure elements");
  }
  const capture = trackPointerCapture(
    [sourceElement, destinationElement],
    (element) => element === destinationElement,
  );

  try {
    const source = new ElementObject(harness.engine);
    source.hydrate();
    const destination = new ElementObject(harness.engine);
    destination.hydrate();
    harness.input.registerObjectElement(source, sourceElement);
    harness.input.registerObjectElement(destination, destinationElement);

    const received: string[] = [];
    let sourceCapturedWhenRejected = false;
    source.event.input.dragStart = ({ objectId, pointerId, handoffTo }) => {
      received.push(`start:${objectId}`);
      try {
        handoffTo(destination);
      } catch (error) {
        received.push(`rejected:${(error as Error).message}`);
        sourceCapturedWhenRejected =
          capture.captures.get(pointerId) === sourceElement;
      }
    };
    source.event.input.drag = ({ objectId }) => {
      received.push(`drag:${objectId}`);
    };
    source.event.input.pointerUp = ({ objectId, event, cancelled }) => {
      received.push(`up:${objectId}:${event.type}:${cancelled}`);
    };
    source.event.input.dragEnd = ({ objectId, event, cancelled }) => {
      received.push(`end:${objectId}:${event.type}:${cancelled}`);
    };
    destination.event.input.drag = ({ objectId }) => {
      received.push(`destination-drag:${objectId}`);
    };
    destination.event.input.pointerUp = ({ objectId, cancelled }) => {
      received.push(`destination-up:${objectId}:${cancelled}`);
    };
    destination.event.input.dragEnd = ({ objectId, cancelled }) => {
      received.push(`destination-end:${objectId}:${cancelled}`);
    };

    sourceElement.dispatchEvent(
      pointerEvent(harness.dom.window, "pointerdown", {
        x: 10,
        y: 10,
        buttons: 1,
        pointerId: 17,
      }),
    );
    sourceElement.dispatchEvent(
      pointerEvent(harness.dom.window, "pointermove", {
        x: 30,
        y: 10,
        buttons: 1,
        pointerId: 17,
      }),
    );

    expect(sourceCapturedWhenRejected).toBe(true);
    expect(capture.captures.get(17)).toBe(sourceElement);
    expect(capture.releases).toEqual([]);

    harness.dom.window.document.dispatchEvent(
      pointerEvent(harness.dom.window, "pointerup", {
        x: 30,
        y: 10,
        buttons: 0,
        pointerId: 17,
      }),
    );

    expect(received).toEqual([
      `start:${source.id}`,
      "rejected:capture failed for 17",
      `drag:${source.id}`,
      `up:${source.id}:pointerup:false`,
      `end:${source.id}:pointerup:false`,
    ]);
    expect(capture.captures.has(17)).toBe(false);
    expect(capture.releases).toEqual([17]);
  } finally {
    harness.cleanup();
  }
});

test("handoff rejects BaseObject and headless destinations synchronously", () => {
  const environment = createEngineEnvironment(
    "<div id='engine'><div id='source'></div></div>",
  );
  const { dom } = environment;
  const container = dom.window.document.querySelector<HTMLElement>("#engine");
  const sourceElement =
    dom.window.document.querySelector<HTMLElement>("#source");
  if (!container || !sourceElement) throw new Error("Missing test elements");
  Object.defineProperty(sourceElement, "setPointerCapture", {
    value: () => {},
  });

  const engine = environment.createEngine();
  const global = environment.global;

  try {
    engine.input.destroy();
    const input = new InputControl(global, engine);
    engine.input = input;
    input.bindContainer(container);
    input.use(drag());
    const source = new ElementObject(engine);
    source.hydrate();
    const baseDestination = new BaseObject(engine);
    baseDestination.hydrate();
    const headlessDestination = new ElementObject(engine);
    headlessDestination.hydrate();
    input.registerObjectElement(source, sourceElement);
    const errors: string[] = [];
    source.event.input.dragStart = ({ handoffTo }) => {
      for (const destination of [baseDestination, headlessDestination]) {
        try {
          handoffTo(destination as ElementObject);
        } catch (error) {
          errors.push((error as Error).message);
        }
      }
    };

    sourceElement.dispatchEvent(
      pointerEvent(dom.window, "pointerdown", {
        x: 0,
        y: 0,
        buttons: 1,
        pointerId: 9,
      }),
    );
    sourceElement.dispatchEvent(
      pointerEvent(dom.window, "pointermove", {
        x: 10,
        y: 0,
        buttons: 1,
        pointerId: 9,
      }),
    );

    expect(errors[0]).toContain("must resolve to an ElementObject");
    expect(errors[1]).toContain("has no connected input element");
    input.destroy();
  } finally {
    environment.cleanup();
  }
});

test("targeted input bubbles leaf-to-root before global fan-out", () => {
  const environment = createEngineEnvironment(
    "<div id='engine'><button id='leaf'></button></div>",
  );
  const { dom } = environment;
  const container = dom.window.document.querySelector<HTMLElement>("#engine");
  const leafElement = dom.window.document.querySelector<HTMLElement>("#leaf");
  if (!container || !leafElement) throw new Error("Missing test elements");

  const engine = environment.createEngine();
  const global = environment.global;

  try {
    engine.input.destroy();
    const input = new InputControl(global, engine);
    engine.input = input;
    input.bindContainer(container);
    input.use(drag());
    const root = new BaseObject(engine);
    root.hydrate();
    const parent = new BaseObject(engine, root);
    parent.hydrate();
    const leaf = new ElementObject(engine, parent);
    leaf.hydrate();
    input.registerObjectElement(leaf, leafElement);
    const order: string[] = [];
    leaf.event.input.pointerDown = (prop) => {
      order.push(`leaf:${prop.objectId}`);
    };
    parent.event.input.pointerDown = (prop) => {
      order.push(`parent:${prop.objectId}`);
    };
    root.event.input.pointerDown = (prop) => {
      order.push(`root:${prop.objectId}`);
    };
    input.subscribeGlobalCursorEvent(
      "pointerDown",
      "global",
      (prop) => order.push(`global:${prop.objectId}`),
      engine,
    );

    leafElement.dispatchEvent(
      pointerEvent(dom.window, "pointerdown", {
        x: 0,
        y: 0,
        buttons: 1,
        pointerId: 3,
      }),
    );

    expect(order).toEqual([
      `leaf:${leaf.id}`,
      `parent:${leaf.id}`,
      `root:${leaf.id}`,
      `global:${leaf.id}`,
    ]);
    input.destroy();
  } finally {
    environment.cleanup();
  }
});
