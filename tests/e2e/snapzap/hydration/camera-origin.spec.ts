import { expect, test, type Page } from "@playwright/test";
import { nextFrame } from "../../shared/frames";
import {
  installCameraProbe,
  readCameraView,
  sampleHydration,
  stopCameraSampling,
  type CameraTestWindow,
  type CameraView,
} from "./camera-probe";

type Origin = "center" | "top-left";
type Activation = "auto" | "manual" | "hidden";

/** Opens a shared SSR fixture with half-scale content and the requested startup conditions. */
async function openFixture(page: Page, origin: Origin, activation: Activation) {
  const params = new URLSearchParams({ origin, zoom: "" });
  if (activation === "auto") params.set("auto", "");
  if (activation === "hidden") params.set("hidden", "");
  await page.goto(`/ssr?${params}`);
  await page.waitForFunction(
    () =>
      typeof (window as unknown as CameraTestWindow).startHydration ===
      "function",
  );
  await installCameraProbe(page);
}

/** Checks independently calculated screen coordinates within one CSS pixel of rounding. */
function expectInitialView(view: CameraView, origin: Origin): void {
  const expectedX = origin === "center" ? view.viewportWidth / 2 : 0;
  const expectedY = origin === "center" ? view.viewportHeight / 2 : 0;
  expect(
    Math.abs(view.originX - expectedX),
    "world origin X",
  ).toBeLessThanOrEqual(1);
  expect(
    Math.abs(view.originY - expectedY),
    "world origin Y",
  ).toBeLessThanOrEqual(1);
  expect(
    Math.abs(view.nodeOffsetX - 40),
    "node X at zoom 0.5",
  ).toBeLessThanOrEqual(1);
  expect(
    Math.abs(view.nodeOffsetY - 45),
    "node Y at zoom 0.5",
  ).toBeLessThanOrEqual(1);
}

/** Verifies camera coordinates remain unchanged after a committed UI update. */
async function expectRetainedView(
  page: Page,
  expected: CameraView,
): Promise<void> {
  await nextFrame(page);
  await nextFrame(page);
  const actual = await readCameraView(page);
  expect(actual.originX).toBeCloseTo(expected.originX, 0);
  expect(actual.originY).toBeCloseTo(expected.originY, 0);
}

for (const origin of ["center", "top-left"] as const) {
  test(`${origin} is rendered without JavaScript`, async ({
    browser,
    baseURL,
  }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    try {
      const page = await context.newPage();
      await page.goto(`${baseURL}/ssr?origin=${origin}&zoom`);
      await installCameraProbe(page);
      expectInitialView(await readCameraView(page), origin);
    } finally {
      await context.close();
    }
  });

  for (const activation of ["auto", "manual", "hidden"] as const) {
    test(`${origin} stays stable through ${activation} activation`, async ({
      page,
    }) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("console", (message) => {
        if (message.type() === "error") errors.push(message.text());
      });
      await openFixture(page, origin, activation);
      try {
        await sampleHydration(page);
        await page.locator("#rerender").click();
        if (activation === "manual") {
          await page.locator("#resize").click();
          await expect(page.locator("#snap-canvas")).toHaveCSS(
            "height",
            "500px",
          );
        }
        if (activation !== "auto") await page.locator("#activate").click();
        await expect(page.locator("#camera-ready")).toHaveText("ready");
        if (activation === "hidden") await page.locator("#reveal").click();
        // Observe the first runtime frames as well as the frames captured during activation.
        for (let frame = 0; frame < 5; frame++) await nextFrame(page);
        const samples = await stopCameraSampling(page);
        expect(samples.length).toBeGreaterThan(3);
        for (const sample of samples) expectInitialView(sample, origin);
        expect(errors).toEqual([]);
      } finally {
        await stopCameraSampling(page);
      }
    });
  }

  test(`${origin} does not reset after interaction, rerender, resize, or origin configuration changes`, async ({
    page,
  }) => {
    await openFixture(page, origin, "auto");
    await page.evaluate(() =>
      (window as unknown as CameraTestWindow).startHydration(),
    );
    await expect(page.locator("#camera-ready")).toHaveText("ready");
    const initial = await readCameraView(page);
    const canvas = await page.locator("#snap-canvas").boundingBox();
    await page.mouse.move(canvas!.x + 30, canvas!.y + 30);
    await page.mouse.down();
    await page.mouse.move(canvas!.x + 60, canvas!.y + 50, { steps: 4 });
    await page.mouse.up();
    const moved = await readCameraView(page);
    expect(Math.abs(moved.originX - initial.originX)).toBeGreaterThan(10);
    await page.locator("#rerender").click();
    await expect(page.locator("#rerender")).toContainText("1");
    await expectRetainedView(page, moved);
    for (const height of [500, 600]) {
      await page.locator("#resize").click();
      await expect(page.locator("#snap-canvas")).toHaveCSS(
        "height",
        `${height}px`,
      );
      await expectRetainedView(page, moved);
    }
    await page.locator("#change-origin").click();
    await expect(page.locator("#configured-origin")).toHaveText(
      origin === "center" ? "top-left" : "center",
    );
    await expectRetainedView(page, moved);
  });
}
