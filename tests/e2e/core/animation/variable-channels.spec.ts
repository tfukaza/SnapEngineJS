import { expect, test } from "@playwright/test";
import { repoRoot } from "../../shared/servers";

// Sequential animations on one target must report their own starting values,
// including before the browser has painted the second animation.

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

test("a subsequent animation starts from its own value", async ({ page }) => {
  const animationModuleUrl = `/@fs${repoRoot}/src/animation.ts`;
  const result = await page.evaluate(async (moduleUrl) => {
    const { AnimationObject } = await import(/* @vite-ignore */ moduleUrl);
    const target = document.createElement("div");
    document.body.appendChild(target);

    const first = new AnimationObject(
      target,
      { $value: [0, 1] },
      { duration: 40 },
    );
    first.play();
    for (let frame = 0; frame < 20 && !first.removalRequested; frame++) {
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => resolve()),
      );
    }

    const firstFinished = first.removalRequested;
    const samples: number[] = [];
    const second = new AnimationObject(
      target,
      { $value: [0.25, 0.75] },
      {
        duration: 800,
        tick: (values: Record<string, number>) => samples.push(values.$value),
      },
    );
    second.play();
    second.progress = 0;
    second.calculateFrame(performance.now());
    second.cancel();
    target.remove();

    return {
      firstFinished,
      firstSample: samples[0] ?? null,
    };
  }, animationModuleUrl);

  expect(result.firstFinished).toBe(true);
  expect(result.firstSample).toBeCloseTo(0.25);
});
