import { expect, test } from "@playwright/test";

test("server markup survives framework hydration and explicit runtime activation", async ({
  page,
  request,
}) => {
  const response = await request.get("/ssr");
  expect(response.status()).toBe(200);
  const html = await response.text();
  expect(html).toContain("Server node A");
  expect(html).toContain("First saved item");
  expect(html).toContain('data-line-id="saved"');
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error" || /hydration/i.test(message.text()))
      errors.push(message.text());
  });
  await page.goto("/ssr");
  const node = page.locator("#node-a");
  await expect(node).toHaveCSS("transform", "matrix(1, 0, 0, 1, 80, 90)");
  await expect(node).toHaveCSS("width", "180px");
  const path = page.locator('[data-line-id="saved"] path');
  await expect(path).toHaveAttribute("d", "M 0,0 C 120, 0 120, 40 240, 40");
  await page.waitForFunction(
    () => typeof (window as any).startHydration === "function",
  );
  await page.evaluate(() => {
    const state = window as any;
    state.savedNode = document.querySelector("#node-a");
    state.savedPath = document.querySelector('[data-line-id="saved"] path');
    state.startHydration();
  });
  await page.locator("#rerender").click();
  await expect(page.locator("#rerender")).toContainText("1");
  await expect(path).toHaveAttribute("d", "M 0,0 C 120, 0 120, 40 240, 40");
  await page.locator("#activate").click();
  await expect(path).not.toHaveAttribute("d", "M 0,0 C 120, 0 120, 40 240, 40");
  expect(
    await page.evaluate(() => {
      const state = window as any;
      return (
        state.savedNode === document.querySelector("#node-a") &&
        state.savedPath ===
          document.querySelector('[data-line-id="saved"] path')
      );
    }),
  ).toBe(true);
  const box = await node.boundingBox();
  await page.mouse.move(box!.x + 70, box!.y + 15);
  await page.mouse.down();
  await page.mouse.move(box!.x + 130, box!.y + 45, { steps: 6 });
  await page.mouse.up();
  await expect(node).not.toHaveCSS("transform", "matrix(1, 0, 0, 1, 80, 90)");
  const liveTransform = await node.evaluate(
    (element) => (element as HTMLElement).style.transform,
  );
  await page.locator("#rerender").click();
  expect(
    await node.evaluate((element) => (element as HTMLElement).style.transform),
  ).toBe(liveTransform);
  await page.evaluate(() => (window as any).unmountFixture());
  await expect(page.locator("#ssr-root")).toBeEmpty();
  expect(errors).toEqual([]);
});

test("the complete initial layout is visible with JavaScript disabled", async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  try {
    const page = await context.newPage();
    await page.goto(`${baseURL}/ssr`);
    await expect(page.locator("#node-a")).toBeVisible();
    await expect(page.locator("#node-a")).toHaveCSS("width", "180px");
    await expect(page.locator('[data-snapsort-item-id="first"]')).toContainText(
      "First saved item",
    );
    await expect(page.locator('[data-snapline-type="group"]')).toHaveCSS(
      "transform",
      "matrix(1, 0, 0, 1, 40, 350)",
    );
    await expect(page.locator('[data-line-id="saved"] path')).toHaveAttribute(
      "d",
      "M 0,0 C 120, 0 120, 40 240, 40",
    );
  } finally {
    await context.close();
  }
});

test("canonical replacements made before activation are buffered", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/ssr");
  await page.waitForFunction(
    () => typeof (window as any).startHydration === "function",
  );
  await page.evaluate(() => (window as any).startHydration());
  await page.locator("#replace-graph").click();
  await expect(page.locator('[data-line-id="saved"]')).toHaveCount(0);
  await expect(page.locator('[data-line-id="replacement"]')).toHaveCount(0);
  await page.locator("#activate").click();
  await expect(page.locator('[data-line-id="replacement"]')).toBeVisible();
  await expect(
    page.locator('[data-line-id="replacement"] path'),
  ).toHaveAttribute("d", /^M 0,0 C /);
  expect(errors).toEqual([]);
});

for (const automatic of [false, true]) {
  test(`client-only content appears after ${automatic ? "automatic" : "manual"} activation`, async ({
    page,
    request,
  }) => {
    const url = `/ssr?clientOnly${automatic ? "&auto" : ""}`;
    const response = await request.get(url);
    const html = await response.text();
    expect(html).toContain('id="snap-canvas"');
    expect(html).not.toContain("Server node A");
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(url);
    await expect(page.locator("#node-a")).toHaveCount(0);
    await page.waitForFunction(
      () => typeof (window as any).startHydration === "function",
    );
    await page.evaluate(() => (window as any).startHydration());
    await page.locator("#rerender").click();
    if (!automatic) {
      await expect(page.locator("#node-a")).toHaveCount(0);
      await page.locator("#activate").click();
    }
    await expect(page.locator("#node-a")).toBeVisible();
    await page.evaluate(() => (window as any).unmountFixture());
    await expect(page.locator("#ssr-root")).toBeEmpty();
    expect(errors).toEqual([]);
  });
}

test("pending props survive activation and adopted items support remount", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/ssr");
  await page.waitForFunction(
    () => typeof (window as any).startHydration === "function",
  );
  await page.evaluate(() => (window as any).startHydration());
  await page.locator("#change-geometry").click();
  await page.locator("#select-item").click();
  const group = page.locator('[data-snapline-type="group"]');
  await expect(group).toHaveCSS("width", "220px");
  await page.locator("#activate").click();
  await expect(group).toHaveCSS("width", "220px");
  await expect(page.locator("#node-a")).toHaveCSS(
    "transform",
    "matrix(1, 0, 0, 1, 140, 90)",
  );
  await page.locator("#inspect-item").click();
  await expect(page.locator("#item-report")).toHaveText(
    JSON.stringify({
      active: true,
      destroyed: false,
      selected: true,
      saved: true,
      members: 1,
    }),
  );
  await page.locator("#toggle-item").click();
  await page.locator("#inspect-item").click();
  await expect(page.locator("#item-report")).toHaveText(
    JSON.stringify({
      active: false,
      destroyed: false,
      selected: true,
      saved: true,
      members: 0,
    }),
  );
  await page.locator("#toggle-item").click();
  await page.locator("#inspect-item").click();
  await expect(page.locator("#item-report")).toHaveText(
    JSON.stringify({
      active: true,
      destroyed: false,
      selected: true,
      saved: true,
      members: 1,
    }),
  );
  const item = page.locator('[data-snapsort-item-id="first"]');
  const handle = item.locator(".snapsort-handle");
  const handleBox = await handle.boundingBox();
  expect(handleBox).not.toBeNull();
  const start = {
    x: handleBox!.x + handleBox!.width / 2,
    y: handleBox!.y + handleBox!.height / 2,
  };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  try {
    await page.mouse.move(start.x + 35, start.y, { steps: 5 });
    await expect(item).toHaveAttribute("data-snapsort-dragging", "true");
    await page.mouse.move(start.x, start.y, { steps: 5 });
  } finally {
    await page.mouse.up();
  }
  await expect(item).not.toHaveAttribute("data-snapsort-dragging", "true");
  await expect(page.locator(".snapsort-item")).toHaveText([
    "First saved item",
    "Second saved item",
  ]);
  expect(errors).toEqual([]);
});
