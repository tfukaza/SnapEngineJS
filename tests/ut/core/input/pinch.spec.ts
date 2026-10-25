import { expect, test } from "bun:test";
import { pinch } from "@snap-engine/core/gestures";
import { ElementObject } from "@snap-engine/core";
import {
  createInputHarness,
  pointerEvent,
  trackPointerCapture,
} from "../_support/input";

for (const scope of ["object", "global"] as const) {
  test(`${scope} pinch handoff preserves raw pointer owners and cancels on destination removal`, () => {
    const h = createInputHarness(
      "<div id='first'></div><div id='second'></div><div id='destination'></div>",
    );
    try {
      h.input.use(pinch());
      const elements = ["first", "second", "destination"].map((id) =>
        h.container.querySelector<HTMLElement>(`#${id}`)!,
      );
      const { captures, releases } = trackPointerCapture(elements);
      const objects = elements.map((element) => {
        const object = new ElementObject(h.engine);
        object.hydrate();
        object.element = element;
        object.hydrate();
        return object;
      });
      const [first, second, destination] = objects;
      const events: string[] = [];
      const callbacks =
        scope === "object" ? first.event.input : h.engine.event.global;
      callbacks.pinchStart = ({ handoffTo }) => {
        events.push("start");
        handoffTo(destination);
      };
      const recipient =
        scope === "object" ? destination.event.input : h.engine.event.global;
      recipient.pinch = () => events.push("move");
      recipient.pinchEnd = ({ cancelled }) => events.push(`end:${cancelled}`);
      first.event.input.pointerUp = ({ event, cancelled }) =>
        events.push(`up:${event.pointerId}:${cancelled}`);
      second.event.input.pointerUp = first.event.input.pointerUp;
      const targets =
        scope === "object" ? [elements[0], elements[0]] : elements;
      const send = (type: string, id: number, x: number) =>
        targets[id - 1].dispatchEvent(
          pointerEvent(h.dom.window, type, {
            pointerId: id,
            pointerType: "touch",
            x,
            y: 0,
            buttons: type === "pointerup" ? 0 : 1,
          }),
        );
      send("pointerdown", 1, 0);
      send("pointerdown", 2, 20);
      send("pointermove", 1, 5);
      expect(events).toEqual(["start", "move"]);
      expect(captures.get(1) === elements[0]).toBe(true);
      expect(captures.get(2) === targets[1]).toBe(true);
      h.input.unregisterObjectElement(destination);
      expect(events.filter((event) => event === "end:true")).toHaveLength(1);
      expect(events.filter((event) => event.startsWith("up:"))).toEqual([
        "up:1:true",
        "up:2:true",
      ]);
      expect(captures.size).toBe(0);
      expect(releases).toEqual([1, 2]);
    } finally {
      h.cleanup();
    }
  });
}
