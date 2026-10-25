import type { JSDOM } from "jsdom";
import { InputControl } from "../../../../src/input";
import { createEngineEnvironment } from "../../_support/engine";

export function pointerEvent(
  window: JSDOM["window"],
  type: string,
  {
    x,
    y,
    buttons,
    pointerId,
    timestamp,
    pointerType = "mouse",
  }: {
    x: number;
    y: number;
    buttons: number;
    pointerId: number;
    timestamp?: number;
    pointerType?: string;
  },
): Event {
  const event = new window.MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX: x,
    clientY: y,
    buttons,
  });
  Object.defineProperty(event, "pointerId", { value: pointerId });
  Object.defineProperty(event, "pointerType", { value: pointerType });
  if (timestamp !== undefined) {
    Object.defineProperty(event, "timeStamp", { value: timestamp });
  }
  return event;
}

export function createInputHarness(markup: string) {
  const environment = createEngineEnvironment(
    `<div id="engine">${markup}</div>`,
  );
  const { dom, global } = environment;
  const container = dom.window.document.querySelector<HTMLElement>("#engine")!;
  const engine = environment.createEngine();
  engine.input.destroy();
  const input = new InputControl(global, engine);
  engine.input = input;
  input.bindContainer(container);
  return { dom, container, engine, input, cleanup: environment.cleanup };
}

export function trackPointerCapture(
  elements: Element[],
  failCapture?: (element: Element, pointerId: number) => boolean,
) {
  const captures = new Map<number, Element>();
  const releases: number[] = [];
  for (const element of elements) {
    Object.defineProperties(element, {
      setPointerCapture: {
        value: (pointerId: number) => {
          if (failCapture?.(element, pointerId)) {
            throw new Error(`capture failed for ${pointerId}`);
          }
          captures.set(pointerId, element);
        },
      },
      hasPointerCapture: {
        value: (pointerId: number) => captures.get(pointerId) === element,
      },
      releasePointerCapture: {
        value: (pointerId: number) => {
          releases.push(pointerId);
          if (captures.get(pointerId) === element) captures.delete(pointerId);
        },
      },
    });
  }
  return { captures, releases };
}
