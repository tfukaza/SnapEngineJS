import { expect, test, type Page } from "@playwright/test";
import { coreImportPath } from "../../shared/servers";

/** Counts exact theme colors from the rendered canvas rather than controller internals. */
async function colors(page: Page) {
  return page.locator('[data-snapline-type="minimap"]').evaluate((element) => {
    const canvas = element as HTMLCanvasElement;
    if (canvas.width === 0 || canvas.height === 0)
      return { blue: 0, purple: 0, red: 0, green: 0 };
    const data = canvas
      .getContext("2d")!
      .getImageData(0, 0, canvas.width, canvas.height).data;
    const counts = { blue: 0, purple: 0, red: 0, green: 0 };
    for (let i = 0; i < data.length; i += 4) {
      const color = `${data[i]},${data[i + 1]},${data[i + 2]}`;
      if (color === "37,99,235") counts.blue++;
      if (color === "147,51,234") counts.purple++;
      if (color === "220,38,38") counts.red++;
      if (color === "22,163,74") counts.green++;
    }
    return counts;
  });
}

/** Runs the same observable canvas and framework lifecycle contracts in each adapter. */
export function minimapTests() {
  test.beforeEach(async ({ page }) => {
    await page.goto("/snapline-minimap");
    await expect
      .poll(async () => (await colors(page)).blue)
      .toBeGreaterThan(200);
  });

  test("camera navigation preserves the miniature and overlay position", async ({
    page,
  }) => {
    const canvas = page.locator('[data-snapline-type="minimap"]');
    const before = await colors(page);
    const bounds = await canvas.boundingBox();
    await page.getByRole("button", { name: "Pan away", exact: true }).click();
    await expect(page.locator("#snap-camera-control")).toHaveCSS(
      "transform",
      "matrix(1, 0, 0, 1, -1000, -1000)",
    );
    expect((await colors(page)).blue).toBe(before.blue);
    expect(await canvas.boundingBox()).toEqual(bounds);
    await page.getByRole("button", { name: "Zoom out", exact: true }).click();
    await expect(page.locator("#snap-camera-control")).not.toHaveCSS(
      "transform",
      "matrix(1, 0, 0, 1, -1000, -1000)",
    );
    expect((await colors(page)).blue).toBe(before.blue);
  });

  test("CSS node size, host size, theme and remount update actual pixels", async ({
    page,
  }) => {
    const initial = await colors(page);
    await page
      .getByRole("button", { name: "Resize node", exact: true })
      .click();
    await expect
      .poll(async () => (await colors(page)).blue)
      .toBeGreaterThan(initial.blue);
    await page
      .getByRole("button", { name: "Resize minimap", exact: true })
      .click();
    await expect
      .poll(() =>
        page
          .locator('canvas[data-snapline-type="minimap"]')
          .evaluate((element) => {
            const canvas = element as HTMLCanvasElement;
            return (
              canvas.width === Math.round(320 * devicePixelRatio) &&
              canvas.height === Math.round(140 * devicePixelRatio)
            );
          }),
      )
      .toBe(true);
    await page
      .getByRole("button", { name: "Change theme", exact: true })
      .click();
    await expect
      .poll(async () => (await colors(page)).purple)
      .toBeGreaterThan(200);
    await page
      .getByRole("button", { name: "Toggle minimap", exact: true })
      .click();
    await expect(page.locator('[data-snapline-type="minimap"]')).toHaveCount(0);
    await page
      .getByRole("button", { name: "Toggle node", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Toggle minimap", exact: true })
      .click();
    await expect
      .poll(async () => (await colors(page)).purple)
      .toBeGreaterThan(200);
  });

  test("canvas clips original viewport edges and paints groups behind nodes at high resolution", async ({
    page,
  }) => {
    const moduleUrl = coreImportPath.replace(
      "/src/index.ts",
      "/assets/snapline/src/minimap-canvas.ts",
    );
    const pixels = await page.evaluate(async (url) => {
      const { paintMinimap } = await import(url);
      const canvas = document.createElement("canvas");
      const theme = {
        background: "#ffffff",
        nodeFill: "#0000ff",
        groupStroke: "#00ff00",
        viewportStroke: "#ff0000",
        strokeWidth: 2,
      };
      const geometry = {
        size: { width: 100, height: 100 },
        nodes: [
          {
            id: "node",
            group: false,
            rect: { x: 10, y: 10, width: 30, height: 30 },
          },
          {
            id: "group",
            group: true,
            rect: { x: 10, y: 10, width: 70, height: 70 },
          },
        ],
        viewport: { x: -20, y: 50, width: 80, height: 30 },
      };
      paintMinimap(canvas, geometry, theme, 2);
      const sample = (x: number, y: number) =>
        Array.from(
          canvas.getContext("2d")!.getImageData(x * 2, y * 2, 1, 1).data,
        );
      const result = {
        width: canvas.width,
        height: canvas.height,
        clipped: sample(0, 60),
        edge: sample(59, 60),
        overlap: sample(10, 20),
        enclosing: [] as number[],
      };
      paintMinimap(
        canvas,
        {
          ...geometry,
          nodes: [],
          viewport: { x: -20, y: -20, width: 140, height: 140 },
        },
        theme,
        2,
      );
      result.enclosing = sample(0, 50);
      return result;
    }, moduleUrl);
    expect(pixels).toEqual({
      width: 200,
      height: 200,
      clipped: [255, 255, 255, 255],
      edge: [255, 0, 0, 255],
      overlap: [0, 0, 255, 255],
      enclosing: [255, 255, 255, 255],
    });
  });
}
