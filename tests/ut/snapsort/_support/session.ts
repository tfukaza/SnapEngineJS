import { expect } from "bun:test";
import { Container, Item, type ContainerOptions } from "@snap-engine/snapsort";
import { builtinStrategies } from "../../../../assets/snapsort/src/drag/drop-strategy";
import { DragSessionController as DragSession } from "../../../../assets/snapsort/src/drag/session";
import { createEngineEnvironment } from "../../_support/engine";

export type StateHarness = ReturnType<typeof createStateHarness>;

export type TestContainerOptions = Omit<ContainerOptions, "itemId">;

export function createStateHarness() {
  const environment = createEngineEnvironment();
  return { ...environment, engine: environment.createEngine() };
}

export function setRect(
  element: HTMLElement,
  {
    x,
    y,
    width,
    height,
  }: { x: number; y: number; width: number; height: number },
): void {
  Object.defineProperty(element, "getBoundingClientRect", {
    configurable: true,
    value: () => new DOMRect(x, y, width, height),
  });
}

export function bindElement(
  harness: StateHarness,
  item: Item,
  parent: HTMLElement,
  id: string,
  rect = { x: 0, y: 0, width: 40, height: 40 },
): HTMLElement {
  const element = harness.document.createElement("div");
  element.dataset.testItem = id;
  setRect(element, rect);
  parent.append(element);
  item.element = element;
  item.hydrate();
  return element;
}

export function mountRoot(
  harness: StateHarness,
  id = "root",
  config: TestContainerOptions = {},
): Container {
  const root = new Container(harness.engine, null, { ...config, itemId: id });
  root.hydrate();
  const element = harness.document.createElement("div");
  setRect(element, { x: 0, y: 0, width: 600, height: 600 });
  harness.document.body.append(element);
  root.element = element;
  root.hydrate();
  return root;
}

export function mountContainer(
  harness: StateHarness,
  parent: Container,
  id: string,
  rect = { x: 0, y: 0, width: 240, height: 240 },
  config: TestContainerOptions = {},
): Container {
  const container = new Container(harness.engine, parent, {
    ...config,
    itemId: id,
  });
  container.hydrate();
  bindElement(harness, container, parent.element!, id, rect);
  parent.attachItem(container);
  return container;
}

export function mountItem(
  harness: StateHarness,
  parent: Container,
  id: string,
  rect = { x: 0, y: 0, width: 40, height: 40 },
): Item {
  const item = new Item(harness.engine, null, { itemId: id });
  item.hydrate();
  bindElement(harness, item, parent.element!, id, rect);
  parent.attachItem(item);
  return item;
}

export function makeSession(
  root: Container,
  item: Item,
  pointerId = 1,
  mode: keyof typeof builtinStrategies = "euclidean",
): DragSession {
  const source = item.getIndexAndContainer();
  if (!source.container) throw new Error("Test item is not attached");
  return new DragSession(
    root,
    [item],
    [
      {
        container: source.container,
        containerMetadata: source.container.metadata,
        index: source.index,
      },
    ],
    builtinStrategies[mode],
    {
      inputType: "pointer",
      prop: {
        objectId: item.id,
        handoffTo() {},
        pointerId,
        start: {
          x: 20,
          y: 20,
          camera: { x: 20, y: 20 },
          screen: { x: 20, y: 20 },
        },
        button: 0,
        isWithinEngine: true,
      },
    },
    item,
  );
}

export function attemptItemDrag(item: Item): void {
  item.dragStart({
    objectId: item.id,
    pointerId: 1,
    start: {
      x: 0,
      y: 0,
      camera: { x: 0, y: 0 },
      screen: { x: 0, y: 0 },
    },
    button: 0,
    isWithinEngine: true,
    handoffTo() {},
  });
}

export function dispatchKeyboardCommand(
  root: Container,
  focusedItem: Item,
  key: string,
  options: KeyboardEventInit = {},
  target: EventTarget | null = focusedItem.inputElement,
): KeyboardEvent {
  const KeyboardEventConstructor =
    focusedItem.element!.ownerDocument.defaultView!.KeyboardEvent;
  const event = new KeyboardEventConstructor("keydown", {
    bubbles: true,
    cancelable: true,
    key,
    ...options,
  });
  Object.defineProperty(event, "target", {
    configurable: true,
    value: target,
  });
  root.event.global.keyDown?.({ event, focusedObject: focusedItem });
  return event;
}

export function expectOrderedChildren(container: Container): void {
  const logicalChildren = container.children.filter(
    (child): child is Item => child instanceof Item,
  );
  expect(new Set(container.itemOrderedList).size).toBe(
    container.itemOrderedList.length,
  );
  expect(new Set(container.itemOrderedList)).toEqual(new Set(logicalChildren));
  for (const item of container.itemOrderedList) {
    expect(item.parent).toBe(container);
  }
}
