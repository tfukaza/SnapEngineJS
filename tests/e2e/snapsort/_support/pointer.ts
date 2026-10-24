import type { Locator, Page } from "@playwright/test";
import { nextFrame, waitForAnimations } from "../../shared/frames";

// Ordinary drag input: no DOM instrumentation or per-frame geometry ledger.
export async function dragPointer(
  page: Page,
  source: Locator,
  delta: { x: number; y: number },
  options: { start?: { x: number; y: number }; steps?: number } = {},
) {
  await source.scrollIntoViewIfNeeded();
  const rect = await source.boundingBox();
  if (!rect) throw new Error("Drag source has no bounding box");
  const start = options.start ?? {
    x: rect.x + rect.width / 2,
    y: rect.y + rect.height / 2,
  };
  const steps = options.steps ?? 24;
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  try {
    // Cross activation threshold before the main trajectory, then let each
    // move reach an engine frame so this models a continuous user gesture.
    const length = Math.hypot(delta.x, delta.y);
    const activation = length === 0 ? 0 : Math.min(4 / length, 1);
    await page.mouse.move(
      start.x + delta.x * activation,
      start.y + delta.y * activation,
    );
    await nextFrame(page);
    for (let step = 1; step <= steps; step++) {
      const ratio = activation + ((1 - activation) * step) / steps;
      await page.mouse.move(
        start.x + delta.x * ratio,
        start.y + delta.y * ratio,
      );
      await nextFrame(page);
    }
  } finally {
    await page.mouse.up();
  }
  await waitForAnimations(page);
}
