import { expect, test } from "@playwright/test";

test("node movement paints retained line geometry and reactive callbacks", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.locator('[data-snapline-type="camera-controls"]'),
  ).toHaveAttribute("data-ready", "true");
  const node = page.locator('[data-snapline-type="node"]').first();
  const line = page.locator('[data-snapline-part="line-path"]');
  await expect(line).toHaveAttribute("d", /M/);
  const original = await line.getAttribute("d");
  const box = (await node.boundingBox())!;
  await page.mouse.move(box.x + 30, box.y + 30);
  await page.mouse.down();
  await page.mouse.move(box.x + 80, box.y + 80, { steps: 8 });
  await page.mouse.up();
  await expect.poll(() => line.getAttribute("d")).not.toBe(original);
  await expect(page.locator("#drag-count")).not.toHaveText("0");
  await expect(page.locator("#drag-count")).toHaveText("1");
  await page.locator("#version").click();
  const moved = (await node.boundingBox())!;
  await page.mouse.move(moved.x + 30, moved.y + 30);
  await page.mouse.down();
  await page.mouse.move(moved.x + 60, moved.y + 60, { steps: 4 });
  await page.mouse.up();
  await expect(page.locator("#drag-count")).toHaveText("2");
  await page.locator("#line").click();
  await expect(line).toHaveCount(0);
  await page.locator("#line").click();
  await expect(line).toHaveAttribute("d", /M/);
  await expect(page.locator('[data-snapline-type="minimap"]')).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("resize regions and placement previews follow native input and cleanup", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.locator('[data-snapline-type="camera-controls"]'),
  ).toHaveAttribute("data-ready", "true");
  const node = page.locator('[data-snapline-type="node"]').first();
  const initial = (await node.boundingBox())!;
  const handle = (await node
    .locator('[data-snapline-part="resize-region"]')
    .boundingBox())!;
  await page.mouse.move(handle.x + 8, handle.y + 8);
  await page.mouse.down();
  await page.mouse.move(handle.x + 48, handle.y + 38, { steps: 8 });
  await page.mouse.up();
  await expect
    .poll(async () => (await node.boundingBox())!.width)
    .toBeGreaterThan(initial.width + 20);
  await page.locator("#place").click();
  await page.mouse.move(600, 450);
  await expect(
    page.locator('[data-snapline-type="placement-preview"]'),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(
    page.locator('[data-snapline-type="placement-preview"]'),
  ).toHaveCount(0);
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("custom line content mounts once and replacement receives current geometry", async ({
  page,
}) => {
  await page.goto("/?custom=true");
  const custom = page.locator("[data-custom-line]");
  await expect(page.locator("#custom-mounts")).toHaveText("1");
  await expect(custom).toHaveAttribute("data-painted", /\d/);
  await page.evaluate(() =>
    Object.assign(window, {
      customLineElement: document.querySelector("[data-custom-line]"),
    }),
  );
  const initialPaint = await custom.getAttribute("data-painted");
  const node = page.locator('[data-snapline-type="node"]').first();
  const box = (await node.boundingBox())!;
  await page.mouse.move(box.x + 20, box.y + 20);
  await page.mouse.down();
  await page.mouse.move(box.x + 60, box.y + 60, { steps: 6 });
  await page.mouse.up();
  expect(
    await page.evaluate(
      () =>
        (window as unknown as { customLineElement: Element })
          .customLineElement === document.querySelector("[data-custom-line]"),
    ),
  ).toBe(true);
  await expect(page.locator("#custom-mounts")).toHaveText("1");
  await expect
    .poll(() => custom.getAttribute("data-painted"))
    .not.toBe(initialPaint);
  const latestPaint = await custom.getAttribute("data-painted");
  await page.locator("#version").click();
  await expect(page.locator("#custom-mounts")).toHaveText("2");
  await expect(page.locator("#custom-disposals")).toHaveText("1");
  await expect(custom).toHaveAttribute("data-painted", latestPaint!);
});

test("replacing a custom connector host retains its active state and input", async ({
  page,
}) => {
  await page.goto("/?custom=true");
  await page.locator("#check-connector").click();
  await expect(page.locator("#connector-status")).toHaveText("true:true");
  await page.evaluate(() =>
    Object.assign(window, {
      previousConnectorHost: document.querySelector("[data-custom-connector]"),
    }),
  );
  await page.locator("#version").click();
  expect(
    await page.evaluate(
      () =>
        (window as unknown as { previousConnectorHost: Element })
          .previousConnectorHost ===
        document.querySelector("[data-custom-connector]"),
    ),
  ).toBe(false);
  await expect(page.locator("[data-custom-connector]")).toHaveAttribute(
    "data-custom-connector",
    "1",
  );
  await page.locator("#check-connector").click();
  await expect(page.locator("#connector-status")).toHaveText("true:true");
  await page.locator("[data-custom-connector]").click();
  await expect(page.locator("#connector-clicks")).toHaveText("1");
  await page.locator("#connector-toggle").click();
  await expect(page.locator("[data-custom-connector]")).toHaveCount(0);
  await page.locator("#connector-toggle").click();
  await page.locator("#check-connector").click();
  await expect(page.locator("#connector-status")).toHaveText("true:true");
  await page.locator("[data-custom-connector]").click();
  await expect(page.locator("#connector-clicks")).toHaveText("2");
});
