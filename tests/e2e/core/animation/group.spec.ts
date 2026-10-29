import { expect, test } from "@playwright/test";
import { repoRoot } from "../../shared/servers";

test("animation groups start together, forward time and progress, and cancel every member", async ({
  page,
}) => {
  await page.goto("/");
  const result = await page.evaluate(async (moduleUrl) => {
    const { AnimationObject, AnimationGroup } = await import(
      /* @vite-ignore */ moduleUrl
    );
    const firstTarget = document.createElement("div");
    const secondTarget = document.createElement("div");
    document.body.append(firstTarget, secondTarget);
    const first = new AnimationObject(
      firstTarget,
      { opacity: [0, 1] },
      { duration: 1000 },
    );
    const second = new AnimationObject(
      secondTarget,
      { opacity: [0, 1] },
      { duration: 2000 },
    );
    const group = new AnimationGroup();
    group.add(first);
    group.add(second);
    try {
      group.play();
      // Observe browser playback beginning before freezing the two independent timelines.
      for (
        let frame = 0;
        frame < 20 && (first.currentTime === 0 || second.currentTime === 0);
        frame++
      ) {
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => resolve()),
        );
      }
      group.pause();
      const startedTogether =
        first.currentTime > 0 &&
        second.currentTime > 0 &&
        Math.abs(first.currentTime - second.currentTime) < 1;
      group.currentTime = 250;
      const absoluteTimes = [
        first.currentTime,
        second.currentTime,
        group.currentTime,
      ];
      const absoluteOpacity = [
        Number(getComputedStyle(firstTarget).opacity),
        Number(getComputedStyle(secondTarget).opacity),
      ];
      group.progress = 0.5;
      const relativeTimes = [first.currentTime, second.currentTime];
      const relativeOpacity = [
        Number(getComputedStyle(firstTarget).opacity),
        Number(getComputedStyle(secondTarget).opacity),
      ];
      group.cancel();
      return {
        startedTogether,
        absoluteTimes,
        absoluteOpacity,
        relativeTimes,
        relativeOpacity,
        remainingEffects:
          firstTarget.getAnimations().length +
          secondTarget.getAnimations().length,
      };
    } finally {
      group.cancel();
      firstTarget.remove();
      secondTarget.remove();
    }
  }, `/@fs${repoRoot}/src/animation.ts`);

  expect(result.startedTogether).toBe(true);
  expect(result.absoluteTimes).toEqual([250, 250, 250]);
  expect(result.absoluteOpacity[0]).toBeCloseTo(0.25, 3);
  expect(result.absoluteOpacity[1]).toBeCloseTo(0.125, 3);
  expect(result.relativeTimes).toEqual([500, 1000]);
  expect(result.relativeOpacity[0]).toBeCloseTo(0.5, 3);
  expect(result.relativeOpacity[1]).toBeCloseTo(0.5, 3);
  expect(result.remainingEffects).toBe(0);
});
