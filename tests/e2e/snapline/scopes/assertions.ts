import { expect, test, type Locator, type Page } from "@playwright/test";

interface ScopeSnapshot {
  scope: string;
  nodes: Array<{ id: string; runtimeId: string; selected: boolean }>;
  lines: Array<{ id: string; runtimeId: string }>;
}

/** Captures active runtime identities from the fixture's scoped typed queries. */
async function snapshot(
  page: Page,
  scope: string,
): Promise<ScopeSnapshot | undefined> {
  return page.evaluate(
    (scope) =>
      (
        window as unknown as {
          __snaplineScopes(): ScopeSnapshot[];
        }
      )
        .__snaplineScopes()
        .find((entry) => entry.scope === scope),
    scope,
  );
}

/** Reads an independently measured native pointer target. */
async function center(element: Locator) {
  const box = await element.boundingBox();
  expect(box).not.toBeNull();
  return { x: box!.x + box!.width / 2, y: box!.y + box!.height / 2 };
}

/** Performs one native connector gesture, including threshold crossing. */
async function connect(page: Page, from: Locator, to: Locator): Promise<void> {
  const start = await center(from);
  const end = await center(to);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 12 });
  await page.mouse.up();
}

/** Exercises independent graphs that deliberately reuse all application IDs. */
export function scopeTests(): void {
  test.beforeEach(async ({ page }) => {
    await page.goto("/snapline-scopes");
    await expect(page.getByTestId("left-out")).toBeVisible();
    await expect(page.getByTestId("right-in")).toBeVisible();
    await expect
      .poll(async () => (await snapshot(page, "left"))?.lines.length)
      .toBe(1);
    await expect
      .poll(async () => (await snapshot(page, "right"))?.lines.length)
      .toBe(1);
  });

  test("native connection gestures stay scoped and preserve unrelated DOM and runtime objects", async ({
    page,
  }) => {
    const right = page.getByTestId("scope-right");
    const rightNode = await page.getByTestId("right-source").elementHandle();
    const rightLine = await right
      .locator("[data-snapline-type='connector-line']")
      .elementHandle();
    if (!rightNode || !rightLine)
      throw new Error("Expected the right graph's retained objects.");
    const before = await snapshot(page, "right");
    expect(before?.nodes.map((node) => node.id)).toEqual(["source", "target"]);
    expect(before?.lines[0].id).toBe("shared-line");
    try {
      await connect(
        page,
        page.getByTestId("left-out"),
        page.getByTestId("right-in"),
      );
      await expect(page.getByTestId("left-line-count")).toHaveText("1");
      await expect(page.getByTestId("right-line-count")).toHaveText("1");
      await expect.poll(() => snapshot(page, "right")).toEqual(before);
      await connect(
        page,
        page.getByTestId("left-out"),
        page.getByTestId("left-in"),
      );
      await expect(page.getByTestId("left-line-count")).toHaveText("2");
      await expect(page.getByTestId("right-line-count")).toHaveText("1");
      await expect.poll(() => snapshot(page, "right")).toEqual(before);
      expect(await rightNode.evaluate((element) => element.isConnected)).toBe(
        true,
      );
      expect(await rightLine.evaluate((element) => element.isConnected)).toBe(
        true,
      );
    } finally {
      await rightNode.dispose();
      await rightLine.dispose();
    }
  });

  test("reused line IDs receive distinct SVG markers within their own retained line", async ({
    page,
  }) => {
    const markers = page.locator(
      "[data-snapline-type='connector-line'] marker",
    );
    await expect(markers).toHaveCount(2);
    const ids = await markers.evaluateAll((elements) =>
      elements.map((element) => element.id),
    );
    expect(ids.every((id) => id.length > 0)).toBe(true);
    expect(new Set(ids).size).toBe(2);
    const references = await page
      .locator("[data-snapline-type='connector-line'] path")
      .evaluateAll((elements) =>
        elements.map((element) => {
          const marker = element.getAttribute("marker-end");
          const id = marker?.startsWith("url(#") ? marker.slice(5, -1) : null;
          return (
            id != null &&
            document.getElementById(id)?.closest("svg") ===
              element.closest("svg")
          );
        }),
      );
    expect(references).toEqual([true, true]);
  });

  test("selection in one graph does not clear another graph's selection", async ({
    page,
  }) => {
    await page.getByTestId("left-source").click();
    await expect
      .poll(
        async () =>
          (await snapshot(page, "left"))?.nodes.find(
            (node) => node.id === "source",
          )?.selected,
      )
      .toBe(true);
    await page.getByTestId("right-source").click();
    await expect
      .poll(
        async () =>
          (await snapshot(page, "right"))?.nodes.find(
            (node) => node.id === "source",
          )?.selected,
      )
      .toBe(true);
    expect(
      (await snapshot(page, "left"))?.nodes.find((node) => node.id === "source")
        ?.selected,
    ).toBe(true);
  });
}
