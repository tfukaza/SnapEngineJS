import { expect, test, type Locator, type Page } from "@playwright/test";

interface CustomSnapshot {
  geometryReady: boolean;
  lineRuntimeId: string;
  otherLineRuntimeId: string;
  sourceRuntimeId: string;
  otherNodeRuntimeId: string;
  writerCalls: number;
}

/** Reads identities from actual engine queries without exposing writer implementation. */
async function snapshot(page: Page): Promise<CustomSnapshot> {
  return page.evaluate(() =>
    (
      window as unknown as {
        __snaplineCustomLine(): CustomSnapshot;
      }
    ).__snaplineCustomLine(),
  );
}

/** Measures an SVG endpoint against the independently rendered connector. */
async function endpointError(
  path: Locator,
  connector: Locator,
  end: boolean,
): Promise<number> {
  const point = await path.evaluate((element, end) => {
    const path = element as SVGPathElement;
    const local = path.getPointAtLength(end ? path.getTotalLength() : 0);
    const screen = local.matrixTransform(path.getScreenCTM()!);
    return { x: screen.x, y: screen.y };
  }, end);
  const box = (await connector.boundingBox())!;
  return Math.hypot(
    point.x - box.x - box.width / 2,
    point.y - box.y - box.height / 2,
  );
}

/** Measures the label's chosen anchor against the actual painted line midpoint. */
async function labelError(page: Page): Promise<number> {
  const point = await page.getByTestId("custom-path").evaluate((element) => {
    const path = element as SVGPathElement;
    const screen = path
      .getPointAtLength(path.getTotalLength() / 2)
      .matrixTransform(path.getScreenCTM()!);
    return { x: screen.x, y: screen.y };
  });
  const label = (await page.getByTestId("custom-label").boundingBox())!;
  return Math.hypot(point.x - label.x, point.y - label.y);
}

/** Verifies the custom Line primitive retains identity while targets and presentation change. */
export function customLineTests(): void {
  test("custom geometry paints retained and replaced targets without remounting the connection", async ({
    page,
  }) => {
    await page.goto("/snapline-custom-line");
    await expect
      .poll(async () => (await snapshot(page)).geometryReady)
      .toBe(true);
    const svg = page.getByTestId("custom-svg");
    const path = page.getByTestId("custom-path");
    const label = page.getByTestId("custom-label");
    await expect(path).toHaveAttribute("data-painted-version", "0");
    await expect(label).toHaveAttribute("data-painted-version", "0");
    await expect
      .poll(async () => (await snapshot(page)).lineRuntimeId)
      .toBeTruthy();
    const before = await snapshot(page);
    for (const id of [
      before.lineRuntimeId,
      before.otherLineRuntimeId,
      before.sourceRuntimeId,
      before.otherNodeRuntimeId,
    ])
      expect(id).toBeTruthy();
    const [svgElement, originalPath, originalLabel, otherLine, otherNode] =
      await Promise.all([
        svg.elementHandle(),
        path.elementHandle(),
        label.elementHandle(),
        page.locator("[data-line-id='other-line']").elementHandle(),
        page.getByTestId("other-source").elementHandle(),
      ]);
    if (
      !svgElement ||
      !originalPath ||
      !originalLabel ||
      !otherLine ||
      !otherNode
    )
      throw new Error("Expected all retained custom graph targets.");
    let replacedPath: Awaited<ReturnType<Locator["elementHandle"]>> = null;
    try {
      const source = page.getByTestId("custom-source");
      const beforeMove = (await source.boundingBox())!;
      const grip = (await source.locator("strong").boundingBox())!;
      await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
      await page.mouse.down();
      await page.mouse.move(
        grip.x + grip.width / 2 + 80,
        grip.y + grip.height / 2 + 30,
        { steps: 10 },
      );
      await expect
        .poll(async () => (await source.boundingBox())!.x - beforeMove.x)
        .toBeGreaterThan(50);
      await expect
        .poll(() => endpointError(path, page.getByTestId("custom-out"), false))
        .toBeLessThan(2);
      await expect
        .poll(() => endpointError(path, page.getByTestId("custom-in"), true))
        .toBeLessThan(2);
      await expect.poll(() => labelError(page)).toBeLessThan(2);
      await page.mouse.up();
      const moved = (await source.boundingBox())!;
      expect((await snapshot(page)).writerCalls).toBeGreaterThan(
        before.writerCalls,
      );
      const currentGeometry = await path.getAttribute("d");
      expect(currentGeometry).toBeTruthy();
      await page
        .getByRole("button", { name: "Change line style", exact: true })
        .click();
      await expect(path).toHaveCSS("stroke", "rgb(51, 102, 204)");
      expect(
        await originalPath.evaluate((element) => element.isConnected),
      ).toBe(true);
      await page
        .getByRole("button", { name: "Replace custom path", exact: true })
        .click();
      await expect(path).toHaveAttribute("data-painted-version", "1");
      await expect(path).toHaveAttribute("d", currentGeometry!);
      expect(
        await originalPath.evaluate((element) => element.isConnected),
      ).toBe(false);
      expect(
        await originalLabel.evaluate((element) => element.isConnected),
      ).toBe(true);
      expect(await svgElement.evaluate((element) => element.isConnected)).toBe(
        true,
      );
      replacedPath = await path.elementHandle();
      if (!replacedPath) throw new Error("Expected the newly painted path.");
      await page
        .getByRole("button", { name: "Replace custom label", exact: true })
        .click();
      await expect(label).toHaveAttribute("data-painted-version", "1");
      await expect.poll(() => labelError(page)).toBeLessThan(2);
      expect(
        await originalLabel.evaluate((element) => element.isConnected),
      ).toBe(false);
      expect(
        await replacedPath.evaluate((element) => element.isConnected),
      ).toBe(true);
      await page.getByRole("button", { name: /^Unrelated rerender / }).click();
      await expect(path).toHaveAttribute("d", currentGeometry!);
      expect(
        await replacedPath.evaluate((element) => element.isConnected),
      ).toBe(true);
      expect(await svgElement.evaluate((element) => element.isConnected)).toBe(
        true,
      );
      expect(await otherLine.evaluate((element) => element.isConnected)).toBe(
        true,
      );
      expect(await otherNode.evaluate((element) => element.isConnected)).toBe(
        true,
      );
      const after = await snapshot(page);
      expect(after.lineRuntimeId).toBe(before.lineRuntimeId);
      expect(after.otherLineRuntimeId).toBe(before.otherLineRuntimeId);
      expect(after.sourceRuntimeId).toBe(before.sourceRuntimeId);
      expect(after.otherNodeRuntimeId).toBe(before.otherNodeRuntimeId);
      expect((await source.boundingBox())!.x).toBeCloseTo(moved.x, 0);
      expect((await source.boundingBox())!.y).toBeCloseTo(moved.y, 0);
    } finally {
      await Promise.all([
        svgElement.dispose(),
        originalPath.dispose(),
        originalLabel.dispose(),
        otherLine.dispose(),
        otherNode.dispose(),
        replacedPath?.dispose(),
      ]);
    }
  });
}
