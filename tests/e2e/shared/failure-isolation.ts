import { expect, test, type Page } from "@playwright/test";

/** Confirms a neighboring engine receives both future frames and fresh native input. */
async function expectHealthyCanvas(page: Page): Promise<void> {
  const healthy = page.locator("#healthy-canvas");
  const frames = healthy.getByTestId("frames");
  const before = Number(await frames.textContent());
  await expect
    .poll(async () => Number(await frames.textContent()))
    .toBeGreaterThan(before);
  const pointers = healthy.getByTestId("pointers");
  const previousPointers = Number(await pointers.textContent());
  await healthy.getByTestId("drag-target").click();
  await expect(pointers).toHaveText(String(previousPointers + 1));
}

/** Registers the shared browser contract against Vanilla or a framework-owned scene. */
export function failureIsolationTests(path: string, framework: boolean): void {
  test("retirement releases a blocked stage without waiting for its promise", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(path);
    const failed = page.locator("#failed-canvas");
    await expect(failed.getByTestId("frames")).not.toHaveText("0");
    await page.locator("#block-stage").click();
    await expect(page.locator("#pending-stage")).toHaveText("pending");
    await failed.getByTestId("drag-target").press("x");
    await expect(failed.getByRole("alert")).toHaveText("Aw, Snap (Engine)");
    await expectHealthyCanvas(page);
    expect(errors).toEqual(["Intentional engine failure"]);
  });

  for (const boxSizing of ["content-box", "border-box"] as const) {
    test(`fallback preserves padded intrinsic canvas bounds with ${boxSizing}`, async ({
      page,
    }) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto(`${path}?intrinsic&boxSizing=${boxSizing}`);
      const failed = page.locator("#failed-canvas");
      await expect(failed.getByTestId("frames")).not.toHaveText("0");
      const before = await failed.boundingBox();
      expect(before!.height).toBe(146); // 100px content + 40px padding + 6px border.
      expect(before!.width).toBe(boxSizing === "content-box" ? 366 : 320);
      await page.locator("#fail-frame").click();
      await expect(failed.getByRole("alert")).toHaveText("Aw, Snap (Engine)");
      expect(await failed.boundingBox()).toEqual(before);
      await expectHealthyCanvas(page);
      expect(errors).toEqual(["Intentional engine failure"]);
    });
  }

  for (const source of ["stage", "frame", "drag", "animation"] as const) {
    test(`${source} failure replaces only its canvas and preserves neighboring interaction`, async ({
      page,
    }) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto(path);
      const failed = page.locator("#failed-canvas");
      const target = failed.getByTestId("drag-target");
      await expect(failed.getByTestId("frames")).not.toHaveText("0");
      const host = await failed.elementHandle();
      const size = await failed.boundingBox();
      await page.locator(`#fail-${source}`).click();
      if (source === "drag") {
        const element = await target.elementHandle();
        await target.evaluate((node) => {
          node.addEventListener("gotpointercapture", (event) => {
            node.dataset.pointerId = String((event as PointerEvent).pointerId);
          });
        });
        const box = await target.boundingBox();
        await page.mouse.move(box!.x + 20, box!.y + 20);
        await page.mouse.down();
        try {
          await page.mouse.move(box!.x + 80, box!.y + 45, { steps: 6 });
          await expect(failed.getByRole("alert")).toHaveText(
            "Aw, Snap (Engine)",
          );
          expect(await element!.getAttribute("data-pointer-id")).toMatch(
            /^\d+$/,
          );
          expect(
            await element!.evaluate((node) =>
              node.hasPointerCapture(Number(node.dataset.pointerId)),
            ),
          ).toBe(false);
        } finally {
          await page.mouse.up();
        }
      }
      await expect(failed.getByRole("alert")).toHaveText("Aw, Snap (Engine)");
      await expect(target).toHaveCount(0);
      expect(await host!.evaluate((node) => node.isConnected)).toBe(true);
      expect(await failed.boundingBox()).toEqual(size);
      await expectHealthyCanvas(page);
      if (framework) {
        await page.locator("#rerender").click();
        await expect(page.locator("#rerender")).toHaveText("Rerender 1");
        await expect(failed.getByRole("alert")).toHaveText("Aw, Snap (Engine)");
        await page.locator("#replace").click();
        await expect(failed.getByRole("alert")).toHaveCount(0);
        await expect(failed.getByTestId("frames")).not.toHaveText("0");
        await failed.getByTestId("drag-target").click();
        await expect(failed.getByTestId("pointers")).toHaveText("1");
        await page.locator("#fail-frame").click();
        await expect(failed.getByRole("alert")).toBeVisible();
        await page.locator("#unmount").click();
        await expect(failed).toHaveCount(0);
        await expectHealthyCanvas(page);
      }
      await expect.poll(() => errors.length).toBe(framework ? 2 : 1);
      expect(errors).toEqual(
        Array(framework ? 2 : 1).fill("Intentional engine failure"),
      );
    });
  }
}
