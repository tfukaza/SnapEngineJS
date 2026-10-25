import { expect, test, type Locator, type Page } from "@playwright/test";
import type { Container, ContainerCallbacks } from "@snap-engine/snapsort";
import { waitForAnimations } from "../../shared/frames";
import { coreImportPath } from "../../shared/servers";

/** Returns the rendered bounds of a visible drag target. */
async function rect(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error("Expected a visible drag target.");
  return box;
}

/** Finds the list whose framework callbacks this fixture exercises. */
async function verticalColumn(page: Page): Promise<Locator> {
  const cell = page.locator(".demo-cell", {
    has: page.getByRole("heading", { name: "Vertical Column" }),
  });
  await expect(cell).toBeVisible();
  return cell.locator(".snapsort-container").first();
}

type FailureKind = "missing-ghost-remove" | "scheduled-move";

/** Injects a callback fault without changing framework-owned DOM or collection state. */
async function injectFailure(page: Page, kind: FailureKind): Promise<void> {
  await page.evaluate(
    async ({ coreImportPath, kind }) => {
      const { GlobalManager } = (await import(
        coreImportPath
      )) as typeof import("@snap-engine/core");
      const cell = [...document.querySelectorAll(".demo-cell")].find(
        (element) =>
          element.querySelector("h2")?.textContent?.trim() ===
          "Vertical Column",
      );
      const element = cell?.querySelector(".snapsort-container");
      const data = GlobalManager.getInstance().data as {
        dragAndDropContainers?: Container[];
      };
      const container = data.dragAndDropContainers?.find(
        (candidate) => candidate.element === element,
      );
      if (!container) throw new Error("Could not find the Vertical Column.");
      if (kind === "missing-ghost-remove") {
        container.callbacks = {
          ...container.callbacks,
          onGhostRemove: undefined,
        };
        return;
      }
      const descriptor = Object.getOwnPropertyDescriptor(
        Object.getPrototypeOf(container),
        "callbacks",
      );
      const read = descriptor?.get;
      const write = descriptor?.set;
      if (!read || !write)
        throw new Error("Container has no callbacks accessor.");
      // Framework commits may replace callbacks while ghosts mount; intercept the
      // latest callback rather than changing how the framework commits state.
      Object.defineProperty(container, "callbacks", {
        configurable: true,
        get() {
          const callbacks = read.call(container) as ContainerCallbacks;
          return {
            ...callbacks,
            onItemMove(
              event: Parameters<
                NonNullable<ContainerCallbacks["onItemMove"]>
              >[0],
            ) {
              callbacks.onItemMove?.(event);
              throw new Error("intentional scheduled onItemMove failure");
            },
          };
        },
        set(callbacks: ContainerCallbacks) {
          write.call(container, callbacks);
        },
      });
    },
    { coreImportPath, kind },
  );
}

/** Starts and releases a small native drag, which activates the faulty callback. */
async function activateDrag(page: Page, item: Locator): Promise<void> {
  const box = await rect(item);
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  try {
    await page.mouse.move(x + 8, y + 8);
    await waitForAnimations(page);
  } finally {
    await page.mouse.up();
  }
}

/** Proves recovery uses a new Engine and ordinary framework-owned drag reconciliation. */
async function expectFreshSceneReorders(page: Page): Promise<void> {
  await page.reload();
  const column = await verticalColumn(page);
  const first = await rect(column.locator(".snapsort-item").first());
  const last = await rect(column.locator(".snapsort-item").last());
  const x = first.x + first.width / 2;
  const y = first.y + first.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  try {
    await page.mouse.move(x + 8, y + 8);
    await waitForAnimations(page);
    await page.mouse.move(
      last.x + last.width / 2,
      last.y + last.height / 2 + 20,
      { steps: 12 },
    );
    await waitForAnimations(page);
  } finally {
    await page.mouse.up();
  }
  await expect(column.locator("[data-snapsort-ghost-entry]")).toHaveCount(0);
  await expect(column.locator(".snapsort-item")).toHaveText([
    "Item 2",
    "Item 3",
    "Item 4",
    "Item 1",
  ]);
}

for (const { kind, message } of [
  { kind: "missing-ghost-remove", message: "callbacks.onGhostRemove" },
  {
    kind: "scheduled-move",
    message: "intentional scheduled onItemMove failure",
  },
] as const) {
  test(`${kind} retires its engine; a fresh scene can reorder normally`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto("/?demo=drop_snap_nested");
    const column = await verticalColumn(page);
    await injectFailure(page, kind);
    await activateDrag(page, column.locator(".snapsort-item").first());
    const canvas = page.locator("#snapsort-combined-demo-canvas");
    await expect(canvas.getByRole("alert")).toHaveText("Aw, Snap (Engine)");
    await expect(canvas.locator(".snapsort-container")).toHaveCount(0);
    await expect(canvas.locator("[data-snapsort-ghost-entry]")).toHaveCount(0);
    await expect.poll(() => errors.length).toBe(1);
    expect(errors[0]).toContain(message);
    await expectFreshSceneReorders(page);
    expect(errors).toHaveLength(1);
  });
}
