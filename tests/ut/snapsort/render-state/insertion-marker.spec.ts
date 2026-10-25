import { expect, test } from "bun:test";
import {
  insertionMarkerRect,
  stockInsertionMarkerRectOptions,
  toContainerLocalRect,
  type InsertionMarkerRectOptions,
} from "@snap-engine/snapsort";
import { createVanillaAdapter } from "../../../../assets/snapsort/src/adapter";
import {
  buildGhostInsertEvent,
  buildGhostRemoveEvent,
  buildGhostSlotLocation,
} from "../../../../assets/snapsort/src/event-builders";
import { makeBox } from "../../../shared/layout";
import {
  createInsertionMarker,
  createRenderTreeHarness,
  stubMeasuredBox,
} from "../_support/render-state";

test("insertionMarkerRect projects through border and scroll with explicit validated options", () => {
  const harness = createRenderTreeHarness();
  try {
    stubMeasuredBox(
      harness.destination,
      makeBox({
        x: 100,
        y: 200,
        width: 240,
        height: 180,
        border: { left: 4, top: 6 },
        padding: { left: 30, top: 24 },
      }),
    );
    const element = document.createElement("div");
    Object.defineProperty(element, "scrollLeft", { value: 11 });
    Object.defineProperty(element, "scrollTop", { value: 13 });
    harness.destination.element = element;
    harness.destination.hydrate();

    const marker = createInsertionMarker(harness, harness.destination, 0, {
      gap: {
        orientation: "horizontal",
        x: 130,
        y: 250,
        length: 100,
      },
    });
    const rect = insertionMarkerRect(marker, {
      thickness: 4,
      startInset: 10,
      endInset: 20,
    });

    expect(rect).toEqual({ x: 47, y: 55, width: 70, height: 4 });
    expect(Object.isFrozen(rect)).toBe(true);
    const projected = toContainerLocalRect(
      { x: 130, y: 250, width: 100, height: 50 },
      harness.destination,
    );
    expect(projected).toEqual({ x: 37, y: 57, width: 100, height: 50 });
    expect(Object.isFrozen(projected)).toBe(true);
    expect(stockInsertionMarkerRectOptions).toEqual({
      thickness: 3,
      startInset: 0,
      endInset: 0,
    });
    expect(Object.isFrozen(stockInsertionMarkerRectOptions)).toBe(true);
    expect(() =>
      insertionMarkerRect(marker, {
        thickness: 4,
        startInset: 80,
        endInset: 40,
      }),
    ).toThrow(/must not exceed marker\.gap\.length/);

    const invalidOptions: ReadonlyArray<{
      field: string;
      options: InsertionMarkerRectOptions;
    }> = [
      {
        field: "thickness",
        options: { thickness: -1, startInset: 0, endInset: 0 },
      },
      {
        field: "startInset",
        options: { thickness: 3, startInset: Number.NaN, endInset: 0 },
      },
      {
        field: "endInset",
        options: {
          thickness: 3,
          startInset: 0,
          endInset: Number.POSITIVE_INFINITY,
        },
      },
    ];
    for (const invalid of invalidOptions) {
      expect(() => insertionMarkerRect(marker, invalid.options)).toThrow(
        invalid.field,
      );
    }

    const unmountedMarker = Object.freeze({
      ...marker,
      location: buildGhostSlotLocation(harness.unrelated, 0),
    });
    expect(() =>
      insertionMarkerRect(unmountedMarker, stockInsertionMarkerRectOptions),
    ).toThrow(/mounted element/);
  } finally {
    harness.cleanup();
  }
});

test("Vanilla insertion markers honor explicit custom rectangle options", () => {
  const harness = createRenderTreeHarness();
  try {
    stubMeasuredBox(
      harness.destination,
      makeBox({
        x: 50,
        y: 80,
        width: 180,
        height: 140,
        border: { left: 2, top: 4 },
      }),
    );
    const destinationElement = document.createElement("div");
    Object.defineProperty(destinationElement, "scrollLeft", { value: 7 });
    Object.defineProperty(destinationElement, "scrollTop", { value: 9 });
    document.body.append(destinationElement);
    harness.destination.element = destinationElement;
    harness.destination.hydrate();
    const marker = createInsertionMarker(harness, harness.destination, 0, {
      gap: { orientation: "horizontal", x: 70, y: 120, length: 100 },
    });
    const adapter = createVanillaAdapter({
      insertionMarker: { thickness: 6, startInset: 10, endInset: 20 },
    });

    adapter.callbacks.onGhostInsert?.(buildGhostInsertEvent(marker, null));

    const markerElement = marker.ghostItem.element;
    if (!markerElement) {
      throw new Error("Expected Vanilla to create the insertion marker.");
    }
    expect(markerElement.dataset.snapsortGhost).toBe("insertion");
    expect(markerElement.style.left).toBe("35px");
    expect(markerElement.style.top).toBe("42px");
    expect(markerElement.style.width).toBe("70px");
    expect(markerElement.style.height).toBe("6px");

    adapter.callbacks.onGhostRemove?.(buildGhostRemoveEvent(marker));
    expect(markerElement.isConnected).toBe(false);
  } finally {
    harness.cleanup();
  }
});
