import { expect, test } from "@playwright/test";

test("camera updates reactively and retains its framework-owned layer", async ({
  page,
}) => {
  await page.goto("/");
  const camera = page.locator("#snap-camera-control");
  await expect(
    page.locator('[data-snapline-type="camera-controls"]'),
  ).toHaveAttribute("data-ready", "true");
  const before = await camera.getAttribute("style");
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  await expect.poll(() => camera.getAttribute("style")).not.toBe(before);
  await page.locator("#lock").click();
  await page.locator("#version").click();
  await expect(camera).toHaveCount(1);
  await expect(page.locator("#sl-background")).toHaveCount(1);
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("panLock changes behavior without replacing the camera layer", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.locator('[data-snapline-type="camera-controls"]'),
  ).toHaveAttribute("data-ready", "true");
  const camera = page.locator("#snap-camera-control");
  const canvas = (await page.locator("#snap-canvas").boundingBox())!;
  const pan = async () => {
    await page.mouse.move(canvas.x + 650, canvas.y + 100);
    await page.mouse.down();
    await page.mouse.move(canvas.x + 700, canvas.y + 120, { steps: 6 });
    await page.mouse.up();
  };
  const initial = await camera.evaluate((element) => element.style.transform);
  await pan();
  await expect
    .poll(() => camera.evaluate((element) => element.style.transform))
    .not.toBe(initial);
  await page.locator("#lock").click();
  const locked = await camera.evaluate((element) => element.style.transform);
  await pan();
  expect(await camera.evaluate((element) => element.style.transform)).toBe(
    locked,
  );
  await page.locator("#lock").click();
  await pan();
  await expect
    .poll(() => camera.evaluate((element) => element.style.transform))
    .not.toBe(locked);
});
