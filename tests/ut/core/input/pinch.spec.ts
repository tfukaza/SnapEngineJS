import { expect, test } from "bun:test";
import { InputControl } from "../../../../src/input";
import { ElementObject } from "../../../../src/object";
import { createEngineEnvironment } from "../../_support/engine";
import {
  createInputHarness,
  pointerEvent,
  trackPointerCapture,
} from "../_support/input";

test("pinch handoff keeps each pointer captured and owned by its origin", () => {
  const environment = createEngineEnvironment(
    "<div id='engine'><div id='source-0'></div><div id='source-1'></div><svg><path id='destination'></path></svg></div>",
  );
  const { dom } = environment;
  const container = dom.window.document.querySelector<HTMLElement>("#engine");
  const sourceElement0 =
    dom.window.document.querySelector<HTMLElement>("#source-0");
  const sourceElement1 =
    dom.window.document.querySelector<HTMLElement>("#source-1");
  const destinationElement =
    dom.window.document.querySelector<SVGPathElement>("#destination");
  if (!container || !sourceElement0 || !sourceElement1 || !destinationElement) {
    throw new Error("Missing test elements");
  }
  const captures = new Map<number, Element>();
  const captureLog: string[] = [];
  for (const element of [sourceElement0, sourceElement1, destinationElement]) {
    Object.defineProperties(element, {
      setPointerCapture: {
        value: (pointerId: number) => {
          captures.set(pointerId, element);
          captureLog.push(`${element.id}:${pointerId}`);
        },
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
    const source0 = new ElementObject(engine);
    const source1 = new ElementObject(engine);
    const destination = new ElementObject<SVGElement>(engine);
    input.registerObjectElement(source0, sourceElement0);
    input.registerObjectElement(source1, sourceElement1);
    input.registerObjectElement(destination, destinationElement);
    const received: string[] = [];
    source0.event.input.pinchStart = ({ objectId, handoffTo }) => {
      received.push(`start:${objectId}`);
      handoffTo(destination);
    };
    source0.event.input.pointerUp = ({ objectId }) => {
      received.push(`up:${objectId}`);
    };
    source0.event.input.dragEnd = ({ objectId }) => {
      received.push(`dragEnd:${objectId}`);
    };
    destination.event.input.pinch = ({ objectId }) => {
      received.push(`pinch:${objectId}`);
    };
    destination.event.input.pinchEnd = ({ objectId, cancelled }) => {
      received.push(`end:${objectId}:${cancelled}`);
    };

    sourceElement0.dispatchEvent(
      pointerEvent(dom.window, "pointerdown", {
        x: 0,
        y: 0,
        buttons: 1,
        pointerId: 1,
      }),
    );
    sourceElement1.dispatchEvent(
      pointerEvent(dom.window, "pointerdown", {
        x: 20,
        y: 0,
        buttons: 1,
        pointerId: 2,
      }),
    );
    sourceElement0.dispatchEvent(
      pointerEvent(dom.window, "pointermove", {
        x: 5,
        y: 0,
        buttons: 1,
        pointerId: 1,
      }),
    );
    dom.window.document.dispatchEvent(
      pointerEvent(dom.window, "pointerup", {
        x: 5,
        y: 0,
        buttons: 0,
        pointerId: 1,
      }),
    );

    expect(received).toEqual([
      `start:${source0.id}`,
      `pinch:${destination.id}`,
      `up:${source0.id}`,
      `dragEnd:${source0.id}`,
      `end:${destination.id}:false`,
    ]);
    expect(captureLog).toEqual(["source-0:1", "source-1:2"]);
    expect(captures.get(2)).toBe(sourceElement1);
    input.destroy();
    expect(captures.size).toBe(0);
  } finally {
    environment.cleanup();
  }
});

test("pinch destination removal cancels both origin-captured pointers", () => {
  const harness = createInputHarness(
    "<div id='source-0'></div><div id='source-1'></div><div id='destination'></div>",
  );
  const sourceElement0 =
    harness.dom.window.document.querySelector<HTMLElement>("#source-0");
  const sourceElement1 =
    harness.dom.window.document.querySelector<HTMLElement>("#source-1");
  const destinationElement =
    harness.dom.window.document.querySelector<HTMLElement>("#destination");
  if (!sourceElement0 || !sourceElement1 || !destinationElement) {
    throw new Error("Missing handoff elements");
  }
  let destinationCaptureAttempts = 0;
  const { captures, releases } = trackPointerCapture(
    [sourceElement0, sourceElement1, destinationElement],
    (element) => {
      if (element !== destinationElement) return false;
      destinationCaptureAttempts++;
      return true;
    },
  );

  try {
    const source0 = new ElementObject(harness.engine);
    const source1 = new ElementObject(harness.engine);
    const destination = new ElementObject(harness.engine);
    harness.input.registerObjectElement(source0, sourceElement0);
    harness.input.registerObjectElement(source1, sourceElement1);
    harness.input.registerObjectElement(destination, destinationElement);
    const terminal: string[] = [];

    source0.event.input.pinchStart = ({ handoffTo }) => handoffTo(destination);
    source0.event.input.pointerUp = ({ event, cancelled }) => {
      terminal.push(`up-0:${event.pointerId}:${cancelled}`);
    };
    source0.event.input.dragEnd = ({ pointerId, cancelled }) => {
      terminal.push(`drag-0:${pointerId}:${cancelled}`);
    };
    source1.event.input.pointerUp = ({ event, cancelled }) => {
      terminal.push(`up-1:${event.pointerId}:${cancelled}`);
    };
    destination.event.input.pinchEnd = ({ cancelled }) => {
      terminal.push(`pinch:${cancelled}`);
    };

    sourceElement0.dispatchEvent(
      pointerEvent(harness.dom.window, "pointerdown", {
        x: 0,
        y: 0,
        buttons: 1,
        pointerId: 1,
      }),
    );
    sourceElement1.dispatchEvent(
      pointerEvent(harness.dom.window, "pointerdown", {
        x: 20,
        y: 0,
        buttons: 1,
        pointerId: 2,
      }),
    );
    sourceElement0.dispatchEvent(
      pointerEvent(harness.dom.window, "pointermove", {
        x: 5,
        y: 0,
        buttons: 1,
        pointerId: 1,
      }),
    );

    expect(captures.get(1)).toBe(sourceElement0);
    expect(captures.get(2)).toBe(sourceElement1);
    expect(destinationCaptureAttempts).toBe(0);

    harness.input.unregisterObjectElement(destination);

    expect(terminal).toEqual([
      "up-0:1:true",
      "drag-0:1:true",
      "pinch:true",
      "up-1:2:true",
    ]);
    expect(captures.size).toBe(0);
    expect(releases).toEqual([1, 2]);
  } finally {
    harness.cleanup();
  }
});
