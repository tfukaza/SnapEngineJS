import { expect, type Locator, type Page } from "@playwright/test";

/** Supplies a real rendered input position rather than reusing engine geometry. */
async function center(element: Locator) {
  const box = await element.boundingBox();
  expect(box).not.toBeNull();
  return { x: box!.x + box!.width / 2, y: box!.y + box!.height / 2 };
}

/** Tests application-owned history grouping and in-place geometry replay. */
export async function verifyHistoryRestoration(page: Page): Promise<void> {
  const history = page.getByTestId("history-position");
  await expect(history).toHaveText("0");
  await page.getByTestId("add-edge").click();
  await expect(history).toHaveText("1");
  const nodes = page.locator("[data-snapline-type='node']");
  const source = nodes.filter({
    has: page.getByRole("heading", { name: "Node A", exact: true }),
  });
  const sourceElement = await source.elementHandle();
  if (!sourceElement) throw new Error("Expected the source node.");
  const runtimeId = await sourceElement.evaluate((element) =>
    (
      window as unknown as {
        __snaplineTest: { nodeRuntimeId(element: Element): string | undefined };
      }
    ).__snaplineTest.nodeRuntimeId(element),
  );
  expect(runtimeId).toBeTruthy();
  const lines = page.locator("[data-snapline-type='connector-line']");
  const lineElement = await lines.elementHandle();
  if (!lineElement) throw new Error("Expected a retained connection SVG.");
  const before = (await source.boundingBox())!;
  try {
    const grip = await center(
      source.getByRole("heading", { name: "Node A", exact: true }),
    );
    await page.mouse.move(grip.x, grip.y);
    await page.mouse.down();
    await page.mouse.move(grip.x + 70, grip.y + 40, { steps: 10 });
    await page.mouse.up();
    await expect(history).toHaveText("2");
    await expect
      .poll(async () => (await source.boundingBox())!.x - before.x)
      .toBeGreaterThan(50);
    const moved = (await source.boundingBox())!;
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await expect(history).toHaveText("1");
    await expect
      .poll(async () => Math.abs((await source.boundingBox())!.x - before.x))
      .toBeLessThan(2);
    await expect
      .poll(async () => Math.abs((await source.boundingBox())!.y - before.y))
      .toBeLessThan(2);
    expect(await sourceElement.evaluate((element) => element.isConnected)).toBe(
      true,
    );
    expect(
      await sourceElement.evaluate((element) =>
        (
          window as unknown as {
            __snaplineTest: {
              nodeRuntimeId(element: Element): string | undefined;
            };
          }
        ).__snaplineTest.nodeRuntimeId(element),
      ),
    ).toBe(runtimeId);
    expect(await lineElement.evaluate((element) => element.isConnected)).toBe(
      true,
    );
    await page.getByRole("button", { name: "Redo", exact: true }).click();
    await expect(history).toHaveText("2");
    await expect
      .poll(async () => Math.abs((await source.boundingBox())!.x - moved.x))
      .toBeLessThan(2);
    await page.getByTestId("show-node-c").click();
    await expect(history).toHaveText("3");
    await expect(lines).toHaveCount(0);
    await expect(page.getByTestId("edge-count")).toHaveText("0");
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await expect(history).toHaveText("2");
    await expect(nodes).toHaveCount(3);
    await expect(lines).toHaveCount(1);
    await expect(lines).toHaveAttribute("data-line-id", "doc-a-c");
    expect(await sourceElement.evaluate((element) => element.isConnected)).toBe(
      true,
    );
    expect(
      await sourceElement.evaluate((element) =>
        (
          window as unknown as {
            __snaplineTest: {
              nodeRuntimeId(element: Element): string | undefined;
            };
          }
        ).__snaplineTest.nodeRuntimeId(element),
      ),
    ).toBe(runtimeId);
    await expect(page.getByTestId("connect-intents")).toHaveText("0");
    await expect(page.getByTestId("disconnect-intents")).toHaveText("1");
  } finally {
    await sourceElement.dispose();
    await lineElement.dispose();
  }
}

/** Verifies transient declarations do not become persistent undo steps. */
export async function verifyIncompleteHistory(page: Page): Promise<void> {
  const history = page.getByTestId("history-position");
  await expect(history).toHaveText("0");
  const source = page
    .locator("[data-snapline-type='node']")
    .filter({ has: page.getByRole("heading", { name: "Node A", exact: true }) })
    .locator("[data-snapline-name='output']");
  const start = await center(source);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(850, 300, { steps: 8 });
  await expect(
    page.locator("[data-snapline-type='connector-line']"),
  ).toHaveCount(1);
  await expect(history).toHaveText("0");
  await page.keyboard.press("Escape");
  await expect(
    page.locator("[data-snapline-type='connector-line']"),
  ).toHaveCount(0);
  await page.mouse.up();
  await expect(page.getByTestId("edge-count")).toHaveText("0");
  await expect(history).toHaveText("0");
  await expect(
    page.getByRole("button", { name: "Undo", exact: true }),
  ).toBeDisabled();
}
