import { expect, test, type Page } from "@playwright/test";
import { nextFrame, waitForAnimations } from "../../shared/frames";

type Rect = { x: number; y: number; width: number; height: number };

/**
 * Records rendered rectangles from before an action until its movement settles.
 * The action may take time to activate; sampling ends after observed movement
 * and animation completion, independent of input dispatch or machine speed.
 */
async function traceRectAnimation(
  page: Page,
  selector: string,
  action: () => Promise<void>,
): Promise<Rect[]> {
  const trace = await page.evaluateHandle((selector) => {
    const trace = { frames: [] as Rect[], requestId: 0 };
    const sample = () => {
      const element = document.querySelector(selector);
      if (element) {
        const rect = element.getBoundingClientRect();
        trace.frames.push({
          x: rect.x,
          y: rect.y,
          width: rect.width,
          height: rect.height,
        });
      }
      trace.requestId = requestAnimationFrame(sample);
    };
    sample();
    return trace;
  }, selector);

  try {
    await action();
    await expect
      .poll(
        () =>
          trace.evaluate(({ frames }) => {
            const source = frames[0];
            return (
              source &&
              frames.some(
                (frame) =>
                  Math.abs(frame.x - source.x) > 1 ||
                  Math.abs(frame.y - source.y) > 1 ||
                  Math.abs(frame.width - source.width) > 1 ||
                  Math.abs(frame.height - source.height) > 1,
              )
            );
          }),
        { message: "the action should visibly move or resize the item" },
      )
      .toBe(true);
    await waitForAnimations(page);
    await nextFrame(page);

    return await trace.evaluate(({ frames }) => frames);
  } finally {
    await trace.evaluate(({ requestId }) => cancelAnimationFrame(requestId));
    await trace.dispose();
  }
}

test("direct movement animates the active item between candidate slots", async ({
  page,
}) => {
  await page.goto("/snapsort-keyboard", { waitUntil: "networkidle" });

  const outline = page.locator('[data-keyboard-handle="outline"]');
  const item = page.locator('[data-task-id="outline"]');
  await outline.focus();
  await page.keyboard.press("Enter");
  // An arrow pressed during activation is consumed without moving the item.
  await expect(item).toHaveAttribute("data-snapsort-dragging", "true");
  const source = await item.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return {
      x: rect.x,
      y: rect.y,
      width: rect.width,
      height: rect.height,
    };
  });

  const frames = await traceRectAnimation(
    page,
    '[data-task-id="outline"]',
    () => page.keyboard.press("ArrowDown"),
  );
  const final = frames.at(-1)!;
  const distinctY = new Set(frames.map((frame) => frame.y.toFixed(2)));

  expect(distinctY.size).toBeGreaterThan(3);
  expect(final.y).toBeGreaterThan(source.y + 20);
  expect(
    frames.some((frame) => frame.y > source.y + 1 && frame.y < final.y - 1),
  ).toBe(true);

  await page.keyboard.press("Escape");
});

test("an arrow pressed while the lift activates never scrolls the page", async ({
  page,
}) => {
  await page.goto("/snapsort-keyboard", { waitUntil: "networkidle" });
  await page.locator('[data-keyboard-handle="outline"]').focus();

  // Dispatch both keys before lift activation can finish. The arrow must
  // still be consumed even though there is no active target yet.
  const arrowPrevented = await page.evaluate(() => {
    const target = document.activeElement!;
    const keydown = (key: string) => {
      const event = new KeyboardEvent("keydown", {
        key,
        bubbles: true,
        cancelable: true,
      });
      target.dispatchEvent(event);
      return event.defaultPrevented;
    };
    keydown("Enter");
    return keydown("ArrowDown");
  });

  expect(arrowPrevented).toBe(true);
  await page.keyboard.press("Escape");
});

test("direct movement interpolates destination width and height", async ({
  page,
}) => {
  await page.goto("/snapsort-keyboard?fixture=resize", {
    waitUntil: "networkidle",
  });

  const item = page.locator('[data-resize-card="resize-dragged"]');
  const source = await item.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
  });

  const frames = await traceRectAnimation(
    page,
    '[data-resize-card="resize-dragged"]',
    () => page.locator("[data-start-direct-resize]").click(),
  );
  const final = frames.at(-1)!;

  expect(final.x).toBeGreaterThan(source.x + 100);
  expect(final.width).toBeLessThan(source.width - 80);
  expect(final.height).toBeGreaterThan(source.height + 30);
  expect(
    frames.some(
      (frame) =>
        frame.x > source.x + 1 &&
        frame.x < final.x - 1 &&
        frame.width < source.width - 1 &&
        frame.width > final.width + 1 &&
        frame.height > source.height + 1 &&
        frame.height < final.height - 1,
    ),
  ).toBe(true);
});

test("keyboard demo reorders, cancels, and preserves focus semantics", async ({
  page,
}) => {
  await page.goto("/snapsort-keyboard", { waitUntil: "networkidle" });

  const taskIds = () =>
    page
      .locator("[data-task-id]")
      .evaluateAll((elements) =>
        elements.map((element) => element.getAttribute("data-task-id")),
      );
  const outline = page.locator('[data-keyboard-handle="outline"]');

  await expect(outline).toBeVisible();
  await outline.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator('[data-task-id="outline"]')).toHaveAttribute(
    "data-snapsort-dragging",
    "true",
  );

  await page.keyboard.press("ArrowDown");
  await expect(page.locator("[data-keyboard-status]")).toContainText(
    "target position 2",
  );
  await page.keyboard.press("Enter");

  await expect
    .poll(taskIds)
    .toEqual(["prototype", "outline", "review", "polish", "ship"]);
  await expect(outline).toBeFocused();

  const orderBeforeCancel = await taskIds();
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Escape");
  await expect.poll(taskIds).toEqual(orderBeforeCancel);
  await expect(outline).toBeFocused();

  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await expect(page.locator('[data-keyboard-handle="review"]')).toBeFocused();
  await expect.poll(taskIds).toEqual(orderBeforeCancel);
  await expect(page.locator('[data-task-id="outline"]')).not.toHaveAttribute(
    "data-snapsort-dragging",
    "true",
  );
});
