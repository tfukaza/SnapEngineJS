import { expect, test, type Locator, type Page } from "@playwright/test";

const skinSelector =
  'style[data-vite-dev-id$="/assets/snapline/src/styles.css"]';
const pathSelector = '[data-snapline-part="line-path"]';

const applicationStyles = `
  [data-snapline-part="connector-surface"] {
    flex: none;
    box-sizing: border-box;
    width: 22px;
    height: 18px;
    border: 3px solid rgb(9, 8, 7);
    border-radius: 0;
    background: rgb(1, 2, 3);
    box-shadow: none;
    cursor: pointer;
  }
  [data-snapline-part="line"] { z-index: 7; }
  [data-snapline-part="line-path"] {
    fill: none;
    stroke: rgb(4, 5, 6);
    stroke-width: 2px;
    stroke-linecap: butt;
  }
  [data-snapline-part="line-arrow"] { fill: rgb(4, 5, 6); }
  [data-snapline-type="selection"] { background: rgb(6, 5, 4); }
`;

/** Exercises the same package presentation contract through each framework binding. */
export function styleTests(): void {
  test.beforeEach(async ({ page }) => {
    await page.goto("/snapline-edges");
    await page.getByTestId("add-edge").click();
    await page.getByRole("button", { name: "Data lines", exact: true }).click();
    await expect(page.locator(pathSelector)).toHaveCount(1);
  });

  test("ordinary application CSS overrides the optional connector and line skin", async ({
    page,
  }) => {
    const port = connector(page, "A", "output");
    const path = page.locator(pathSelector);
    await expect(port).toHaveCSS("background-color", "rgb(79, 70, 229)");
    await expect(path).toHaveCSS("stroke", "rgb(84, 84, 84)");

    await page.addStyleTag({ content: applicationStyles });
    await expect(port).toHaveCSS("width", "22px");
    await expect(port).toHaveCSS("height", "18px");
    await expect(port).toHaveCSS("background-color", "rgb(1, 2, 3)");
    await expect(port).toHaveCSS("border-top-color", "rgb(9, 8, 7)");
    await expect(port).toHaveCSS("border-top-width", "3px");
    await expect(port).toHaveCSS("border-radius", "0px");
    await expect(port).toHaveCSS("box-shadow", "none");
    await expect(port).toHaveCSS("cursor", "pointer");
    await expect(port).toHaveCSS("pointer-events", "auto");
    await expect(path).toHaveCSS("stroke", "rgb(4, 5, 6)");
    await expect(path).toHaveCSS("stroke-width", "2px");
    await expect(path).toHaveCSS("stroke-linecap", "butt");
    await expect(path).toHaveCSS("fill", "none");
    await expect(page.locator('[data-snapline-part="line-arrow"]')).toHaveCSS(
      "fill",
      "rgb(4, 5, 6)",
    );
    await expect(page.locator('[data-snapline-part="line"]')).toHaveCSS(
      "z-index",
      "7",
    );
    await expect(page.locator('[data-snapline-type="selection"]')).toHaveCSS(
      "background-color",
      "rgb(6, 5, 4)",
    );
  });

  test("application styling supports native reconnection without the optional skin", async ({
    page,
  }) => {
    const skin = page.locator(skinSelector);
    await expect(skin).toHaveCount(1);
    await skin.evaluate((element: HTMLStyleElement) => {
      element.sheet!.disabled = true;
    });
    try {
      const port = connector(page, "A", "output");
      await expect(port).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
      await expect(port).toHaveCSS("box-shadow", "none");
      await expect(port).toHaveCSS("pointer-events", "auto");
      await expect(page.locator(pathSelector)).toHaveCSS("stroke", "none");
      await expect(page.locator(pathSelector)).toHaveAttribute("d", /\S/);
      await expect(page.locator('[data-snapline-type="selection"]')).toHaveCSS(
        "background-color",
        "rgba(0, 0, 0, 0)",
      );

      await page.addStyleTag({ content: applicationStyles });
      await expect(port).toHaveCSS("background-color", "rgb(1, 2, 3)");
      await expect(page.locator(pathSelector)).toHaveCSS(
        "stroke",
        "rgb(4, 5, 6)",
      );
      const from = await center(connector(page, "C", "input"));
      const to = await center(connector(page, "B", "input"));
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(to.x, to.y, { steps: 12 });
      await page.mouse.up();
      await expect(page.getByTestId("intent-log")).toHaveText("reconnect:a->b");
      await expect(page.getByTestId("edge-count")).toHaveText("1");
      await expect(page.locator('[data-snapline-part="line"]')).toHaveAttribute(
        "data-line-id",
        "doc-a-c",
      );
      await expect(page.locator(pathSelector)).toHaveCSS(
        "stroke",
        "rgb(4, 5, 6)",
      );
    } finally {
      await skin.evaluate((element: HTMLStyleElement) => {
        element.sheet!.disabled = false;
      });
    }
  });
}

/** Locates the built-in connector belonging to a labeled fixture node. */
function connector(
  page: Page,
  node: string,
  port: "input" | "output",
): Locator {
  return page
    .locator('[data-snapline-type="node"]')
    .filter({
      has: page.getByRole("heading", { name: `Node ${node}`, exact: true }),
    })
    .locator(`[data-snapline-name="${port}"]`);
}

/** Reads the center of the application-styled native input surface. */
async function center(element: Locator): Promise<{ x: number; y: number }> {
  const box = await element.boundingBox();
  expect(box).not.toBeNull();
  return { x: box!.x + box!.width / 2, y: box!.y + box!.height / 2 };
}
