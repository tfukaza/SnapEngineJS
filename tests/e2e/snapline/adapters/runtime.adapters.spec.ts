import { expect, test } from "@playwright/test";
import { repoRoot } from "../../shared/servers";
const probe = `/@fs${repoRoot}/tests/fixtures/shared/runtime-probe.ts`;

test("imperative geometry snapshots replay dimensions and incident lines in place", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator("#hydrated")).toHaveText("true");
  await expect(
    page.locator('[data-snapline-part="line-path"]'),
  ).toHaveAttribute("d", /M/);
  const result = await page.evaluate(
    async (url) => (await import(url)).replayGeometry(),
    probe,
  );
  expect(result.moved.x).toBe(result.before.x + 70);
  expect(result.moved.y).toBe(result.before.y + 40);
  expect(result.moved.width).toBe(result.before.width + 30);
  expect(result.restored).toEqual(result.before);
  expect(result.movedPath).not.toBe(result.originalPath);
  expect(result.restoredPath).toBe(result.originalPath);
  expect(result.sameNode).toBe(true);
  expect(result.samePath).toBe(true);
});

test("continuous geometry updates retain rendered targets without blank frames or structural churn", async ({
  page,
}) => {
  await page.goto("/?custom=true");
  await expect(page.locator("[data-custom-line]")).toHaveAttribute(
    "data-painted",
    /\d/,
  );
  const result = await page.evaluate(
    async (url) => (await import(url)).sampleGeometryFrames(),
    probe,
  );
  expect(result.blankFrames).toBe(0);
  expect(result.structuralChanges).toBe(0);
  expect(result.distinctPaints).toBeGreaterThan(20);
  expect(result.sameCustom).toBe(true);
  expect(result.samePath).toBe(true);
  await expect(page.locator("#custom-mounts")).toHaveText("1");
});

test("canceling an unfinished connection preserves saved lines and permits the next gesture", async ({
  page,
}) => {
  await page.goto("/");
  const saved = page.locator('[data-snapline-part="line-path"]');
  await expect(saved).toHaveAttribute("d", /M/);
  const original = await saved.getAttribute("d");
  const start = (await page
    .locator('[data-snapline-name="out"]')
    .boundingBox())!;
  for (let attempt = 0; attempt < 2; attempt++) {
    await page.mouse.move(
      start.x + start.width / 2,
      start.y + start.height / 2,
    );
    await page.mouse.down();
    await page.mouse.move(start.x + 80, start.y + 100, { steps: 3 });
    await expect(
      page.locator('[data-snapline-type="connector-line"]'),
    ).toHaveCount(2);
    await page.keyboard.press("Escape");
    await page.mouse.up();
    await expect(
      page.locator('[data-snapline-type="connector-line"]'),
    ).toHaveCount(1);
    await expect(saved).toHaveAttribute("d", original!);
  }
  await expect(page.getByRole("alert")).toHaveCount(0);
});
