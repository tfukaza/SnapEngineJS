import { expect, test } from "bun:test";
import { ElementObject, Camera, Engine } from "@snap-engine/core";
import { drag, pinch, swipe } from "@snap-engine/core/gestures";
import type { InputRecognizer } from "../../../../src/input";
import {
  createInputHarness,
  pointerEvent,
  trackPointerCapture,
} from "../_support/input";

/** Creates real input owners and a deterministic native-event driver. */
function fixture(...recognizers: InputRecognizer[]) {
  const h = createInputHarness("<div id='first'></div><div id='second'></div>");
  const elements = ["first", "second"].map((id) =>
    h.container.querySelector<HTMLElement>(`#${id}`)!,
  );
  const owners = elements.map((element) => {
    const object = new ElementObject(h.engine);
    object.hydrate();
    object.element = element;
    object.hydrate();
    return object;
  });
  const capture = trackPointerCapture(elements);
  if (recognizers.length) h.input.use(...recognizers);
  const send = (
    type: string,
    id: number,
    x: number,
    y = 0,
    time = 0,
    target = 0,
    pointerType = "touch",
  ) => {
    elements[target].dispatchEvent(
      pointerEvent(h.dom.window, `pointer${type}`, {
        pointerId: id,
        pointerType,
        x,
        y,
        timestamp: time,
        buttons: type === "up" || type === "cancel" ? 0 : 1,
      }),
    );
  };
  const stroke = (id: number, target = 0) => {
    send("down", id, 0, 0, 0, target);
    send("move", id, 60, 0, 100, target);
    send("up", id, 60, 0, 150, target);
  };
  return { ...h, ...capture, owners, send, stroke };
}

test("raw callbacks work without recognizers and both global surfaces support replacement/removal", () => {
  const h = fixture();
  try {
    const calls: string[] = [];
    h.owners[0].event.input.pointerDown = () => calls.push("object");
    h.engine.event.global.pointerDown = () => calls.push("old");
    h.engine.event.global.pointerDown = () => calls.push("engine");
    h.owners[1].event.global.pointerDown = () => calls.push("old-object");
    h.owners[1].event.global.pointerDown = () => calls.push("global-object");
    h.owners[0].event.input.drag = () => calls.push("drag");
    h.engine.event.global.swipe = () => calls.push("swipe");
    h.stroke(1);
    expect(calls).toEqual(["object", "engine", "global-object"]);
    expect(h.captures.size).toBe(0);
    h.engine.event.global.pointerDown = null;
    h.owners[1].event.global.pointerDown = null;
    h.stroke(2);
    expect(calls).toEqual(["object", "engine", "global-object", "object"]);
  } finally {
    h.cleanup();
  }
});

test("identical registrations share recognition and last disposal cancels only derived input", () => {
  const h = fixture();
  try {
    const releaseFirst = h.input.use(drag());
    const releaseSecond = h.input.use(drag());
    const calls: string[] = [];
    h.owners[0].event.input.dragStart = () => calls.push("start");
    h.owners[0].event.input.dragEnd = ({ cancelled }) =>
      calls.push(`end:${cancelled}`);
    h.owners[0].event.input.pointerUp = () => calls.push("up");
    h.stroke(1);
    releaseFirst();
    releaseFirst();
    h.send("down", 2, 0);
    h.send("move", 2, 10);
    releaseSecond();
    releaseSecond();
    expect(calls).toEqual(["start", "up", "end:false", "start", "end:true"]);
    h.send("up", 2, 10);
    h.stroke(3);
    expect(calls).toEqual([
      "start",
      "up",
      "end:false",
      "start",
      "end:true",
      "up",
      "up",
    ]);
    expect(h.captures.size).toBe(0);
  } finally {
    h.cleanup();
  }
});

test("conflicting multi-installation is atomic and invalid settings fail before attaching", () => {
  const h = fixture(drag());
  try {
    expect(() => h.input.use(swipe(), drag({ threshold: 8 }))).toThrow(
      "Conflicting",
    );
    expect(() => swipe({ minDistance: NaN })).toThrow();
    expect(() => drag({ maxSimultaneousDrags: 1.5 })).toThrow();
    let swipes = 0;
    let drags = 0;
    h.engine.event.global.swipe = () => swipes++;
    h.engine.event.global.dragStart = () => drags++;
    h.stroke(1);
    expect(swipes).toBe(0);
    expect(drags).toBe(1);
  } finally {
    h.cleanup();
  }
});

test("targeted groups require one starting object while global pinch spans different owners", () => {
  const h = fixture(drag(), pinch());
  try {
    const events: string[] = [];
    for (const [index, owner] of h.owners.entries()) {
      owner.event.input.dragStart = () => events.push(`drag:${index}`);
      owner.event.input.pinchStart = () => events.push(`pinch:${index}`);
    }
    h.engine.event.global.pinchStart = () => events.push("global-pinch");
    h.send("down", 1, 0);
    h.send("move", 1, 10);
    h.send("down", 2, 20, 0, 10, 1);
    h.send("move", 2, 30, 0, 20, 1);
    expect(events).toEqual(["drag:0", "global-pinch", "drag:1"]);
  } finally {
    h.cleanup();
  }
});

test("one-to-two-to-three contacts cancel derived sessions without cancelling raw contacts", () => {
  const h = fixture(drag(), pinch(), swipe({ fingers: [1, 3] }));
  try {
    const events: string[] = [];
    const callbacks = h.owners[0].event.input;
    callbacks.dragStart = () => events.push("drag");
    callbacks.dragEnd = ({ cancelled }) => events.push(`dragEnd:${cancelled}`);
    callbacks.pinchStart = () => events.push("pinch");
    callbacks.pinchEnd = ({ cancelled }) =>
      events.push(`pinchEnd:${cancelled}`);
    callbacks.pointerUp = ({ cancelled }) => events.push(`up:${cancelled}`);
    callbacks.swipe = ({ fingers }) => events.push(`swipe:${fingers}`);
    h.send("down", 1, 0);
    h.send("move", 1, 10);
    h.send("down", 2, 20, 0, 20);
    h.send("down", 3, 40, 0, 40);
    expect(events).toEqual(["drag", "dragEnd:true", "pinch", "pinchEnd:true"]);
    h.send("up", 1, 60, 0, 100);
    h.send("move", 2, 80, 0, 110);
    h.send("up", 2, 80, 0, 120);
    h.send("move", 3, 100, 0, 130);
    expect(events.filter((event) => event.startsWith("swipe"))).toEqual([]);
    h.send("up", 3, 100, 0, 140);
    expect(events.slice(4)).toEqual([
      "up:false",
      "up:false",
      "up:false",
      "swipe:3",
    ]);
    h.stroke(4);
    expect(events.slice(-4)).toEqual([
      "drag",
      "up:false",
      "dragEnd:false",
      "swipe:1",
    ]);
  } finally {
    h.cleanup();
  }
});

test("a late claim cancels global pinch while object capture and recognition remain active", () => {
  const h = fixture(pinch());
  try {
    const events: string[] = [];
    h.engine.event.global.pinchEnd = ({ cancelled }) =>
      events.push(`global-end:${cancelled}`);
    h.engine.event.global.pinch = () => events.push("global-move");
    h.owners[0].event.input.pinch = () => events.push("object-move");
    h.send("down", 1, 0);
    h.send("down", 2, 20);
    h.input.claimPointer(1);
    expect(events).toEqual(["global-end:true"]);
    expect(h.captures.size).toBe(2);
    h.input.releasePointerClaim(1);
    h.send("move", 1, 5);
    expect(events).toEqual(["global-end:true", "object-move"]);
    h.send("up", 1, 5);
    h.send("up", 2, 20);
    expect(h.captures.size).toBe(0);
  } finally {
    h.cleanup();
  }
});

for (const [dx, dy, direction] of [
  [50, 0, "right"],
  [-50, 0, "left"],
  [0, -50, "up"],
  [0, 50, "down"],
] as const) {
  test(`swipe recognizes ${direction} from the final release sample at exact distance/duration boundaries`, () => {
    const h = fixture(swipe());
    try {
      const events: string[] = [];
      h.engine.event.global.swipe = (event) =>
        events.push(`${event.direction}:${event.duration}:${event.fingers}`);
      h.send("down", 1, 0);
      h.send("up", 1, dx, dy, 500);
      h.send("down", 2, 0);
      h.send("up", 2, dx, dy, 501);
      h.send("down", 3, 0);
      h.send("up", 3, dx * 0.99, dy * 0.99, 100);
      expect(events).toEqual([`${direction}:500:1`]);
    } finally {
      h.cleanup();
    }
  });
}

for (const invalid of [
  "opposed",
  "late",
  "cancel",
  "extra",
  "short",
] as const) {
  test(`three-finger swipe rejects ${invalid} groups`, () => {
    const h = fixture(swipe({ fingers: [3] }));
    try {
      let count = 0;
      h.engine.event.global.swipe = () => count++;
      for (let id = 1; id <= (invalid === "extra" ? 4 : 3); id++) {
        h.send("down", id, 0, 0, id === 3 && invalid === "late" ? 151 : 0);
      }
      for (let id = 1; id <= (invalid === "extra" ? 4 : 3); id++) {
        const x =
          id === 3
            ? invalid === "opposed"
              ? -100
              : invalid === "short"
                ? 49
                : 100
            : 100;
        h.send(
          invalid === "cancel" && id === 3 ? "cancel" : "up",
          id,
          x,
          0,
          200,
        );
      }
      expect(count).toBe(0);
    } finally {
      h.cleanup();
    }
  });
}

test("contact count suppresses missing higher-count recognizers and mouse/pen never swipe or pinch", () => {
  const h = fixture(drag(), swipe({ fingers: [1, 3] }));
  try {
    const events: string[] = [];
    h.engine.event.global.dragStart = () => events.push("drag");
    h.engine.event.global.swipe = () => events.push("swipe");
    h.send("down", 1, 0);
    h.send("down", 2, 10);
    h.send("move", 1, 60);
    h.send("up", 1, 60);
    h.send("up", 2, 70);
    expect(events).toEqual([]);
    for (const pointerType of ["mouse", "pen"]) {
      h.send("down", 3, 0, 0, 0, 0, pointerType);
      h.send("move", 3, 60, 0, 50, 0, pointerType);
      h.send("up", 3, 60, 0, 100, 0, pointerType);
    }
    expect(events).toEqual(["drag", "drag"]);
  } finally {
    h.cleanup();
  }
});

test("disposal during dragStart produces one cancellation and a fresh installation waits for a new stream", () => {
  const h = fixture();
  try {
    const events: string[] = [];
    const release = h.input.use(drag());
    h.owners[0].event.input.dragStart = () => {
      events.push("start");
      release();
    };
    h.owners[0].event.input.drag = () => events.push("move");
    h.owners[0].event.input.dragEnd = ({ cancelled }) =>
      events.push(`end:${cancelled}`);
    h.send("down", 1, 0);
    h.send("move", 1, 10);
    h.input.use(drag());
    h.send("move", 1, 30);
    h.send("up", 1, 60);
    expect(events).toEqual(["start", "end:true"]);
    h.owners[0].event.input.dragStart = () => events.push("fresh");
    h.stroke(2);
    expect(events.slice(-3)).toEqual(["fresh", "move", "end:false"]);
  } finally {
    h.cleanup();
  }
});

test("swipe thresholds remain screen pixels with a zoomed camera", () => {
  const h = fixture(swipe());
  try {
    h.engine.camera = new Camera(h.engine, { zoomBounds: { min: 4, max: 4 } });
    expect(h.engine.camera.zoom).toBe(4);
    const events: number[] = [];
    h.engine.event.global.swipe = ({ end, start }) =>
      events.push(end.screen.x - start.screen.x);
    h.stroke(1);
    expect(events).toEqual([60]);
  } finally {
    h.cleanup();
  }
});

test("asset acquisitions honor installed drag settings and release only their own references", () => {
  const h = fixture();
  try {
    const app = h.input.use(drag({ threshold: 20 }));
    const asset = h.input.acquire(drag());
    app();
    let starts = 0;
    h.engine.event.global.dragStart = () => starts++;
    h.send("down", 1, 0);
    h.send("move", 1, 10);
    expect(starts).toBe(0);
    h.send("move", 1, 20);
    h.send("up", 1, 20);
    expect(starts).toBe(1);
    asset();
    h.stroke(2);
    expect(starts).toBe(1);
  } finally {
    h.cleanup();
  }
});

test("pinch requires touch contacts even when mouse and pen are down together", () => {
  const h = fixture(drag(), pinch(), swipe({ fingers: [1, 3] }));
  try {
    const events: string[] = [];
    h.engine.event.global.pinchStart = () => events.push("pinch");
    h.engine.event.global.swipe = () => events.push("swipe");
    h.send("down", 1, 0, 0, 0, 0, "mouse");
    h.send("down", 2, 20, 0, 0, 0, "pen");
    h.send("move", 1, 60, 0, 50, 0, "mouse");
    h.send("move", 2, 80, 0, 50, 0, "pen");
    h.send("up", 1, 60, 0, 100, 0, "mouse");
    h.send("up", 2, 80, 0, 100, 0, "pen");
    expect(events).toEqual([]);
    h.send("down", 3, 0);
    h.send("down", 4, 20);
    expect(events).toEqual(["pinch"]);
  } finally {
    h.cleanup();
  }
});

test("engine-wide callbacks and recognizer lifetimes are isolated between engines", () => {
  const h = fixture(drag());
  const other = new Engine();
  try {
    const container = h.dom.window.document.createElement("div");
    h.dom.window.document.body.append(container);
    other.assignDom(container);
    other.hydrate();
    other.input.use(drag());
    const owner = new ElementObject(other);
    owner.hydrate();
    owner.element = container;
    owner.hydrate();
    const calls: string[] = [];
    h.engine.event.global.dragStart = () => calls.push("first");
    other.event.global.dragStart = () => calls.push("other");
    h.stroke(1);
    for (const [type, x] of [
      ["pointerdown", 0],
      ["pointermove", 60],
      ["pointerup", 60],
    ] as const) {
      container.dispatchEvent(
        pointerEvent(h.dom.window, type, {
          pointerId: 2,
          pointerType: "touch",
          x,
          y: 0,
          buttons: type === "pointerup" ? 0 : 1,
        }),
      );
    }
    expect(calls).toEqual(["first", "other"]);
    other.destroy();
    h.stroke(3);
    expect(calls).toEqual(["first", "other", "first"]);
  } finally {
    other.destroy();
    h.cleanup();
  }
});

test("a second owner's targeted drag can claim before its move reaches global pinch", () => {
  const h = fixture(drag(), pinch());
  try {
    const events: string[] = [];
    h.owners[1].event.input.dragStart = ({ pointerId }) => {
      events.push("object-start");
      h.input.claimPointer(pointerId);
    };
    h.owners[1].event.input.drag = () => events.push("object-move");
    h.engine.event.global.pinch = () => events.push("global-move");
    h.engine.event.global.pinchEnd = ({ cancelled }) =>
      events.push(`global-end:${cancelled}`);
    h.send("down", 1, 0);
    h.send("down", 2, 20, 0, 0, 1);
    h.send("move", 2, 30, 0, 50, 1);
    expect(events).toEqual(["object-start", "global-end:true", "object-move"]);
    expect(h.captures.has(2)).toBe(true);
  } finally {
    h.cleanup();
  }
});

test("an installation during held input waits for all existing and joining contacts to lift", () => {
  const h = fixture();
  try {
    let swipes = 0;
    h.engine.event.global.swipe = () => swipes++;
    h.send("down", 1, 0);
    h.input.use(swipe({ fingers: [1, 3] }));
    h.send("down", 2, 0);
    h.send("up", 1, 60, 0, 100);
    h.send("up", 2, 60, 0, 100);
    expect(swipes).toBe(0);
    h.stroke(3);
    expect(swipes).toBe(1);
  } finally {
    h.cleanup();
  }
});

test("a new stream started from dragEnd is independent of the retiring group", () => {
  const h = fixture(drag());
  try {
    const ids: number[] = [];
    h.owners[0].event.input.dragStart = ({ pointerId }) => ids.push(pointerId);
    h.owners[0].event.input.dragEnd = ({ pointerId }) => {
      if (pointerId === 1) h.send("down", 2, 0);
    };
    h.stroke(1);
    h.send("move", 2, 10);
    h.send("up", 2, 10);
    expect(ids).toEqual([1, 2]);
  } finally {
    h.cleanup();
  }
});

test("three-finger swipe accepts the join boundary and custom swipe thresholds", () => {
  const h = fixture(
    swipe({ fingers: [3], minDistance: 10, maxDuration: 600, joinWindow: 150 }),
  );
  try {
    let count = 0;
    h.engine.event.global.swipe = () => count++;
    h.send("down", 1, 0);
    h.send("down", 2, 20, 0, 100);
    h.send("down", 3, 40, 0, 150);
    h.send("up", 1, 10, 0, 600);
    h.send("up", 2, 30, 0, 600);
    expect(count).toBe(0);
    h.send("up", 3, 50, 0, 600);
    expect(count).toBe(1);
  } finally {
    h.cleanup();
  }
});

test("a new stream started from raw pointerUp cannot join the ending group", () => {
  const h = fixture(drag(), pinch());
  try {
    const events: string[] = [];
    h.owners[0].event.input.dragStart = ({ pointerId }) =>
      events.push(`start:${pointerId}`);
    h.owners[0].event.input.dragEnd = ({ pointerId, cancelled }) =>
      events.push(`end:${pointerId}:${cancelled}`);
    h.owners[0].event.input.pinchStart = () => events.push("pinch");
    h.owners[0].event.input.pointerUp = ({ event }) => {
      if (event.pointerId === 1) h.send("down", 2, 0);
    };
    h.stroke(1);
    h.send("move", 2, 10);
    h.send("up", 2, 10);
    expect(events).toEqual([
      "start:1",
      "end:1:false",
      "start:2",
      "end:2:false",
    ]);
  } finally {
    h.cleanup();
  }
});

test("disposing pinch leaves three-finger swipe capture and recognition intact", () => {
  const h = fixture(swipe({ fingers: [3] }));
  try {
    const releasePinch = h.input.use(pinch());
    let count = 0;
    h.engine.event.global.swipe = () => count++;
    h.send("down", 1, 0);
    h.send("down", 2, 20);
    h.send("down", 3, 40);
    releasePinch();
    expect(h.captures.size).toBe(3);
    h.send("up", 1, 60, 0, 100);
    h.send("up", 2, 80, 0, 100);
    h.send("up", 3, 100, 0, 100);
    expect(count).toBe(1);
    expect(h.captures.size).toBe(0);
  } finally {
    h.cleanup();
  }
});
