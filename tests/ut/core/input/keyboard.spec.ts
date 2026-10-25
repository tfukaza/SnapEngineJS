import { expect, test } from "bun:test";
import {
  BaseObject,
  ElementObject,
  type DomElement,
} from "../../../../src/object";
import { createInputHarness } from "../_support/input";

test("keydown exposes the focused input-alias owner through targeted bubbling and global dispatch", () => {
  const harness = createInputHarness(
    '<div id="item"><div id="handle"><button id="focus">Focus</button></div></div>',
  );
  const handleElement =
    harness.dom.window.document.querySelector<HTMLElement>("#handle");
  const focusElement =
    harness.dom.window.document.querySelector<HTMLButtonElement>("#focus");
  if (!handleElement || !focusElement) {
    throw new Error("Missing keyboard input elements");
  }

  try {
    const root = new BaseObject(harness.engine);
    root.hydrate();
    const parent = new BaseObject(harness.engine, root);
    parent.hydrate();
    const focusedObject = new ElementObject(harness.engine, parent);
    focusedObject.hydrate();
    focusedObject.addInputAlias(handleElement);

    const deliveries: Array<{
      scope: string;
      focusedObject: ElementObject<DomElement> | null;
      event: KeyboardEvent;
    }> = [];
    focusedObject.event.input.keyDown = (prop) => {
      deliveries.push({ scope: "leaf", ...prop });
    };
    parent.event.input.keyDown = (prop) => {
      deliveries.push({ scope: "parent", ...prop });
    };
    root.event.input.keyDown = (prop) => {
      deliveries.push({ scope: "root", ...prop });
    };
    harness.input.subscribeGlobalCursorEvent(
      "keyDown",
      "keyboard-global",
      (prop) => deliveries.push({ scope: "global", ...prop }),
      harness.engine,
    );

    focusElement.focus();
    const event = new harness.dom.window.KeyboardEvent("keydown", {
      bubbles: true,
      cancelable: true,
      composed: true,
      key: "Enter",
    });
    focusElement.dispatchEvent(event);

    expect(harness.dom.window.document.activeElement).toBe(focusElement);
    expect(deliveries.map(({ scope }) => scope)).toEqual([
      "leaf",
      "parent",
      "root",
      "global",
    ]);
    for (const delivery of deliveries) {
      expect(delivery.focusedObject).toBe(focusedObject);
      expect(delivery.event).toBe(event);
      expect(delivery.event.key).toBe("Enter");
    }

    harness.input.destroy();
    focusElement.dispatchEvent(
      new harness.dom.window.KeyboardEvent("keydown", {
        bubbles: true,
        key: "Escape",
      }),
    );
    expect(deliveries).toHaveLength(4);
  } finally {
    harness.cleanup();
  }
});

test("global keydown receives null when the focused element has no registered owner", () => {
  const harness = createInputHarness('<button id="focus">Focus</button>');
  const focusElement =
    harness.dom.window.document.querySelector<HTMLButtonElement>("#focus");
  if (!focusElement) throw new Error("Missing keyboard input element");

  try {
    const deliveries: Array<ElementObject<DomElement> | null> = [];
    harness.engine.event.global.keyDown = ({ focusedObject }) => {
      deliveries.push(focusedObject);
    };

    focusElement.focus();
    focusElement.dispatchEvent(
      new harness.dom.window.KeyboardEvent("keydown", {
        bubbles: true,
        key: "Enter",
      }),
    );

    expect(deliveries).toEqual([null]);
  } finally {
    harness.cleanup();
  }
});
