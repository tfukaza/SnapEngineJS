import { expect, test, type Locator, type Page } from "@playwright/test";
import { nextFrame, waitForAnimations } from "../../shared/frames";

/** Read direct application children, excluding transient insertion markers. */
async function childIds(container: Locator): Promise<string[]> {
  return container
    .locator(":scope > [data-tree-item]")
    .evaluateAll((nodes) =>
      nodes.map((node) => node.getAttribute("data-tree-item")!),
    );
}

/** Start a native drag at the specified horizontal offset in its handle. */
async function beginDrag(page: Page, node: Locator, grabOffset: number) {
  const handle = node.locator(":scope > .tree-row .tree-handle");
  const rect = await handle.boundingBox();
  if (!rect) throw new Error("Missing drag handle");
  await page.mouse.move(rect.x + grabOffset, rect.y + rect.height / 2);
  await page.mouse.down();
  await page.mouse.move(rect.x + grabOffset + 5, rect.y + rect.height / 2);
  await nextFrame(page);
}

/** Let a fixed pointer coordinate reach the engine before observing its marker. */
async function pointAt(page: Page, x: number, y: number) {
  await page.mouse.move(x, y, { steps: 8 });
  await nextFrame(page);
}

/** Assert both semantic ownership and the visible insertion line's position. */
async function expectMarker(
  root: Locator,
  parent: string,
  x: number,
  y: number,
) {
  const marker = root.locator('[data-snapsort-ghost="insertion"]');
  await expect(marker).toHaveCount(1);
  await expect
    .poll(() =>
      marker.evaluate(
        (node) =>
          node.closest("[data-tree-item]")?.getAttribute("data-tree-item") ??
          "root",
      ),
    )
    .toBe(parent);
  await expect
    .poll(async () => Math.abs((await marker.boundingBox())!.x - x))
    .toBeLessThan(0.75);
  await expect
    .poll(async () => {
      const rect = (await marker.boundingBox())!;
      return Math.abs(rect.y + rect.height / 2 - y);
    })
    .toBeLessThan(0.75);
}

test.describe("Nested insertion depth", { tag: "@layout" }, () => {
  for (const grabOffset of [8, 160]) {
    test(`cursor selects inner and outer append slots with grab offset ${grabOffset}`, async ({
      page,
    }) => {
      await page.goto("/snapsort-insertion-tree", { waitUntil: "networkidle" });
      const root = page.locator("[data-tree-root]");
      const tab = (id: string) => root.locator(`[data-tree-item="${id}"]`);
      const group = tab("tab-3");
      const groupRect = (await group.boundingBox())!;
      const childRect = (await tab("subtab-2").boundingBox())!;
      const boundaryY = groupRect.y + groupRect.height;

      await beginDrag(page, tab("tab-4"), grabOffset);
      try {
        for (const nested of [false, true, false, true]) {
          const x = nested ? childRect.x : groupRect.x;
          // Keep y fixed inside the bottom two pixels that previously blocked appending.
          await pointAt(page, x + 2, boundaryY - 2);
          await expectMarker(root, nested ? "tab-3" : "root", x, boundaryY);
        }
      } finally {
        await page.mouse.up();
      }
      await waitForAnimations(page);
      await expect
        .poll(() => childIds(group))
        .toEqual(["subtab-1", "subtab-2", "tab-4"]);
      await expect
        .poll(() => childIds(root))
        .toEqual(["tab-1", "tab-2", "tab-3"]);

      const expandedGroup = (await group.boundingBox())!;
      await beginDrag(page, tab("tab-4"), grabOffset);
      try {
        await pointAt(
          page,
          expandedGroup.x + 2,
          expandedGroup.y + expandedGroup.height - 2,
        );
        await expectMarker(
          root,
          "root",
          expandedGroup.x,
          expandedGroup.y + expandedGroup.height,
        );
      } finally {
        await page.mouse.up();
      }
      await waitForAnimations(page);
      await expect
        .poll(() => childIds(group))
        .toEqual(["subtab-1", "subtab-2"]);
      await expect
        .poll(() => childIds(root))
        .toEqual(["tab-1", "tab-2", "tab-3", "tab-4"]);
    });
  }

  test("collapsed destinations reject children and moving a group preserves its subtree", async ({
    page,
  }) => {
    await page.goto("/snapsort-insertion-tree", { waitUntil: "networkidle" });
    const root = page.locator("[data-tree-root]");
    const group = root.locator('[data-tree-item="tab-3"]');
    const source = root.locator('[data-tree-item="tab-4"]');
    await page
      .getByRole("button", { name: "Toggle tab-3", exact: true })
      .click();
    await expect(group.locator("[data-tree-item]")).toHaveCount(0);
    const rect = (await group.boundingBox())!;
    await beginDrag(page, source, 20);
    try {
      // At the collapsed header's center, its empty child slot would otherwise win.
      await pointAt(page, rect.x + 30, rect.y + rect.height / 2);
      await expect
        .poll(() =>
          root
            .locator('[data-snapsort-ghost="insertion"]')
            .evaluate(
              (node) =>
                node
                  .closest("[data-tree-item]")
                  ?.getAttribute("data-tree-item") ?? "root",
            ),
        )
        .toBe("root");
    } finally {
      await page.mouse.up();
    }
    await waitForAnimations(page);
    await expect(source).toHaveAttribute("data-tree-parent", "root");
    await page
      .getByRole("button", { name: "Toggle tab-3", exact: true })
      .click();
    await expect.poll(() => childIds(group)).toEqual(["subtab-1", "subtab-2"]);

    const first = (await root
      .locator('[data-tree-item="tab-1"]')
      .boundingBox())!;
    await beginDrag(page, group, 20);
    try {
      await pointAt(page, first.x + 2, first.y - 2);
      await expectMarker(root, "root", first.x, first.y);
    } finally {
      await page.mouse.up();
    }
    await waitForAnimations(page);
    await expect.poll(async () => (await childIds(root))[0]).toBe("tab-3");
    await expect.poll(() => childIds(group)).toEqual(["subtab-1", "subtab-2"]);
  });
});
