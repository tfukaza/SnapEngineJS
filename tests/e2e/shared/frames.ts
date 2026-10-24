import { expect, type Page } from "@playwright/test";

// Pace pointer movement and sample transient geometry on rendered frames.
export async function nextFrame(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => resolve());
      }),
  );
}

// Give input handlers and the engine's read/write stages a paint opportunity,
// then observe actual Web Animations completion. No guessed duration or retry.
export async function waitForAnimations(page: Page) {
  await nextFrame(page);
  await nextFrame(page);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          document
            .getAnimations()
            .filter(
              (animation) =>
                animation.pending || animation.playState === "running",
            ).length,
      ),
    )
    .toBe(0);
}
