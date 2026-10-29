import { expect, test } from "@playwright/test";

/** Verifies placement ownership and application records through both framework bindings. */
export function placementTests(): void {
  test("queried placement previews and commits one application-owned node", async ({
    page,
  }) => {
    await page.goto("/snapline-placement");
    const status = page.getByTestId("placement-status");
    await expect(status).toHaveAttribute("data-ready", "true");
    const box = (await page.locator("#placement-canvas").boundingBox())!;
    await page.getByRole("button", { name: "Place item", exact: true }).click();
    await page.mouse.move(box.x + 200, box.y + 150);
    const preview = page.locator('[data-snapline-type="placement-preview"]');
    await expect(preview).toBeVisible();
    expect((await preview.boundingBox())!.x).toBeCloseTo(box.x + 160, 0);
    expect((await preview.boundingBox())!.y).toBeCloseTo(box.y + 130, 0);
    await page.mouse.click(box.x + 200, box.y + 150);
    await expect(status).toHaveText("1");
    await expect(preview).toHaveCount(0);
    const node = page.locator('[data-snapline-type="node"]');
    await expect(node).toHaveText("Placed item");
    expect((await node.boundingBox())!.x).toBeCloseTo(box.x + 160, 0);
    expect((await node.boundingBox())!.y).toBeCloseTo(box.y + 130, 0);
  });

  test("removing a placed node preserves the surviving keyed DOM element", async ({
    page,
  }) => {
    await page.goto("/snapline-placement");
    const status = page.getByTestId("placement-status");
    await expect(status).toHaveAttribute("data-ready", "true");
    const box = (await page.locator("#placement-canvas").boundingBox())!;
    for (const offset of [150, 320]) {
      await page
        .getByRole("button", { name: "Place item", exact: true })
        .click();
      await expect(status).toHaveAttribute("data-active", "true");
      await page.mouse.click(box.x + offset, box.y + 180);
    }
    const nodes = page.locator('[data-snapline-type="node"]');
    await expect(nodes).toHaveCount(2);
    const surviving = await nodes.nth(1).elementHandle();
    if (!surviving) throw new Error("Expected the second placed node.");
    try {
      await page
        .getByRole("button", { name: "Remove first node", exact: true })
        .click();
      await expect(nodes).toHaveCount(1);
      await expect(status).toHaveText("1");
      expect(
        await surviving.evaluate(
          (element) =>
            element.isConnected &&
            document.querySelector('[data-snapline-type="node"]') === element,
        ),
      ).toBe(true);
    } finally {
      await surviving.dispose();
    }
  });

  test("escape, secondary input and owner removal cancel without adding records", async ({
    page,
  }) => {
    await page.goto("/snapline-placement");
    const status = page.getByTestId("placement-status");
    await expect(status).toHaveAttribute("data-ready", "true");
    await page.getByRole("button", { name: "Place item", exact: true }).click();
    const box = (await page.locator("#placement-canvas").boundingBox())!;
    const preview = page.locator('[data-snapline-type="placement-preview"]');
    await page.mouse.move(box.x + 180, box.y + 130);
    await expect(status).toHaveAttribute("data-active", "true");
    await expect(preview).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(status).toHaveAttribute("data-reason", "escape");
    await expect(status).toHaveAttribute("data-active", "false");
    await expect(preview).toHaveCount(0);
    await page.getByRole("button", { name: "Place item", exact: true }).click();
    await page.mouse.move(box.x + 180, box.y + 130);
    await expect(status).toHaveAttribute("data-active", "true");
    await expect(preview).toBeVisible();
    await page.mouse.click(box.x + 180, box.y + 130, { button: "right" });
    await expect(status).toHaveAttribute("data-reason", "secondary-button");
    await expect(status).toHaveAttribute("data-active", "false");
    await expect(preview).toHaveCount(0);
    await page.getByRole("button", { name: "Place item", exact: true }).click();
    await page.mouse.move(box.x + 180, box.y + 130);
    await expect(status).toHaveAttribute("data-active", "true");
    await expect(preview).toBeVisible();
    await page.getByRole("button", { name: "Toggle placement" }).click();
    await expect(status).toHaveAttribute("data-ready", "false");
    await expect(status).toHaveAttribute("data-reason", "cancel");
    await expect(status).toHaveAttribute("data-active", "false");
    await expect(preview).toHaveCount(0);
    await expect(status).toHaveText("0");
    await page.getByRole("button", { name: "Toggle placement" }).click();
    await expect(status).toHaveAttribute("data-ready", "true");
    await page.getByRole("button", { name: "Place item", exact: true }).click();
    await page.mouse.move(box.x + 220, box.y + 170);
    await expect(preview).toBeVisible();
    await page.mouse.click(box.x + 220, box.y + 170);
    await expect(status).toHaveText("1");
    await expect(page.locator('[data-snapline-type="node"]')).toHaveCount(1);
  });
}
