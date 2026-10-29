import { expect, type Locator, type Page } from "@playwright/test";

const lineSelector = "[data-snapline-type='connector-line']";

/** Reconnects a canonical line's input, then moves each endpoint independently. */
export async function verifyReconnectedLineMovement(page: Page): Promise<void> {
  await page.evaluate(() => document.fonts.ready);
  await page.getByTestId("add-edge").click();
  const lines = page.locator(lineSelector);
  const path = lines.locator("path");
  const source = connector(page, "a:output");
  const oldInput = await center(connector(page, "c:input"));
  const nextInput = await center(connector(page, "b:input"));
  const retained = await lines.elementHandle();
  if (!retained) throw new Error("Expected an existing SVG before reconnect.");
  const runtimeId = await runtimeLineId(page, "doc-a-c");
  await page.mouse.move(oldInput.x, oldInput.y);
  await page.mouse.down();
  await page.mouse.move(nextInput.x, nextInput.y, { steps: 12 });
  await page.mouse.up();
  await expect(lines).toHaveCount(1);
  await expect(lines).toHaveAttribute("data-line-id", "doc-a-c");
  expect(
    await retained.evaluate(
      (element) =>
        element.isConnected &&
        document.querySelector("[data-snapline-type='connector-line']") ===
          element,
    ),
  ).toBe(true);
  expect(await runtimeLineId(page, "doc-a-c")).toBe(runtimeId);
  await retained.dispose();
  await expect(page.getByTestId("edge-count")).toHaveText("1");
  await expect(page.getByTestId("intent-log")).toHaveText("reconnect:a->b");

  const target = connector(page, "b:input");
  await expect.poll(() => endpointError(path, target, true)).toBeLessThan(2);
  for (const title of ["Node A", "Node B"]) {
    const moving = title === "Node A" ? source : target;
    const stationary = title === "Node A" ? target : source;
    const movingBefore = await center(moving);
    const stationaryBefore = await center(stationary);
    const grip = await center(
      page.getByRole("heading", { name: title, exact: true }),
    );
    await page.mouse.move(grip.x, grip.y);
    await page.mouse.down();
    await page.mouse.move(grip.x + 60, grip.y + 30, { steps: 8 });
    await expect
      .poll(async () => (await center(moving)).x - movingBefore.x)
      .toBeGreaterThan(30);
    await expect
      .poll(async () => {
        const point = await center(stationary);
        return Math.hypot(
          point.x - stationaryBefore.x,
          point.y - stationaryBefore.y,
        );
      })
      .toBeLessThan(2);
    await expect.poll(() => endpointError(path, source, false)).toBeLessThan(2);
    await expect.poll(() => endpointError(path, target, true)).toBeLessThan(2);
    await page.mouse.up();
    await expect.poll(() => endpointError(path, source, false)).toBeLessThan(2);
    await expect.poll(() => endpointError(path, target, true)).toBeLessThan(2);
  }
  await expect(lines).toHaveCount(1);
  await expect(lines).toHaveAttribute("data-line-id", "doc-a-c");
  await expect(page.getByTestId("edge-count")).toHaveText("1");
  await expect(page.getByTestId("intent-log")).toHaveText("reconnect:a->b");
}

/** Finds a connector by its graph-global domain identity. */
function connector(page: Page, id: string): Locator {
  const [node, port] = id.split(":");
  return page
    .locator("[data-snapline-type='node']")
    .filter({
      has: page.getByRole("heading", {
        name: `Node ${node.toUpperCase()}`,
        exact: true,
      }),
    })
    .locator(`[data-snapline-name='${port}']`);
}

/** Reads a visible DOM target's center in screen coordinates. */
async function center(element: Locator) {
  const box = await element.boundingBox();
  expect(box).not.toBeNull();
  return { x: box!.x + box!.width / 2, y: box!.y + box!.height / 2 };
}

/** Measures the painted SVG endpoint against its independently measured connector. */
async function endpointError(path: Locator, target: Locator, end: boolean) {
  const point = await path.evaluate((element, atEnd) => {
    const curve = element as SVGPathElement;
    const local = curve.getPointAtLength(atEnd ? curve.getTotalLength() : 0);
    const screen = local.matrixTransform(curve.getScreenCTM()!);
    return { x: screen.x, y: screen.y };
  }, end);
  const anchor = await center(target);
  return Math.hypot(point.x - anchor.x, point.y - anchor.y);
}

/** Exercises payload-driven component changes without changing graph topology. */
export async function verifyLinePresentation(page: Page): Promise<void> {
  await page.evaluate(() => document.fonts.ready);
  await page.getByTestId("add-edge").click();
  const lines = page.locator(lineSelector);
  const path = lines.locator("path");
  await expect(lines).toHaveCount(1);
  await expect(lines).toHaveAttribute("data-line-id", "doc-a-c");
  await expect(path).toHaveCSS("stroke", "rgb(249, 115, 22)");
  await expect(lines.locator("marker")).toHaveCount(0);

  const source = connector(page, "a:output");
  const stationaryTarget = connector(page, "c:input");
  const sourceBefore = await center(source);
  const targetBefore = await center(stationaryTarget);
  await expect.poll(() => endpointError(path, source, false)).toBeLessThan(2);
  await expect
    .poll(() => endpointError(path, stationaryTarget, true))
    .toBeLessThan(2);

  const sourceGrip = await center(
    page.getByRole("heading", { name: "Node A", exact: true }),
  );
  await page.mouse.move(sourceGrip.x, sourceGrip.y);
  await page.mouse.down();
  await page.mouse.move(sourceGrip.x + 80, sourceGrip.y + 40, { steps: 8 });
  await page.mouse.up();
  await expect
    .poll(async () => (await center(source)).x - sourceBefore.x)
    .toBeGreaterThan(50);
  await expect
    .poll(async () =>
      Math.hypot(
        (await center(stationaryTarget)).x - targetBefore.x,
        (await center(stationaryTarget)).y - targetBefore.y,
      ),
    )
    .toBeLessThan(2);
  await expect.poll(() => endpointError(path, source, false)).toBeLessThan(2);
  await expect
    .poll(() => endpointError(path, stationaryTarget, true))
    .toBeLessThan(2);

  await page.getByRole("button", { name: "Data lines", exact: true }).click();
  await expect(path).toHaveCSS("stroke", "rgb(84, 84, 84)");
  await expect(path).toHaveAttribute("marker-end", /^url\(#.+\)$/);
  expect(
    await path.evaluate((element) => {
      const reference = element.getAttribute("marker-end")!;
      const markerId = reference.slice(5, -1);
      return element.closest("svg")?.querySelector("marker")?.id === markerId;
    }),
  ).toBe(true);
  await expect(lines).toHaveCount(1);
  await expect(lines).toHaveAttribute("data-line-id", "doc-a-c");
  await expect
    .poll(() => endpointError(path, connector(page, "c:input"), true))
    .toBeLessThan(2);

  await page
    .getByRole("button", { name: "Execution lines", exact: true })
    .click();
  await expect(path).toHaveCSS("stroke", "rgb(249, 115, 22)");
  await expect(lines.locator("marker")).toHaveCount(0);
  await expect(lines).toHaveCount(1);
  await expect(lines).toHaveAttribute("data-line-id", "doc-a-c");
  await expect(page.getByTestId("edge-count")).toHaveText("1");
  await expect(page.getByTestId("connect-intents")).toHaveText("0");
  await expect(page.getByTestId("intent-log")).toBeEmpty();

  const target = connector(page, "c:input");
  const before = await center(target);
  const grip = await center(
    page.getByRole("heading", { name: "Node C", exact: true }),
  );
  await page.mouse.move(grip.x, grip.y);
  await page.mouse.down();
  await page.mouse.move(grip.x + 90, grip.y + 45, { steps: 8 });
  await page.mouse.up();
  await expect
    .poll(async () => (await center(target)).x - before.x)
    .toBeGreaterThan(50);
  await expect.poll(() => endpointError(path, target, true)).toBeLessThan(2);
  await expect
    .poll(() => endpointError(path, connector(page, "a:output"), false))
    .toBeLessThan(2);
}

/** Verifies the supplied component paints a free preview and its accepted connection. */
export async function verifyLinePreview(page: Page): Promise<void> {
  const source = await center(connector(page, "a:output"));
  const target = await center(connector(page, "b:input"));
  await page.mouse.move(source.x, source.y);
  await page.mouse.down();
  await page.mouse.move(850, 300, { steps: 8 });
  const lines = page.locator(lineSelector);
  const path = lines.locator("path");
  await expect(lines).toHaveCount(1);
  await expect(lines).toHaveCSS("visibility", "visible");
  await expect(path).toHaveCSS("stroke", "rgb(249, 115, 22)");
  await expect
    .poll(() =>
      path.evaluate((element) => (element as SVGPathElement).getTotalLength()),
    )
    .toBeGreaterThan(100);
  // The incomplete line is already an application-owned record.
  await expect(page.getByTestId("edge-count")).toHaveText("1");
  await expect(page.getByTestId("connect-intents")).toHaveText("0");
  const id = await lines.getAttribute("data-line-id");
  expect(id).toBeTruthy();
  const retained = await lines.elementHandle();
  if (!retained) throw new Error("Expected the incomplete line SVG.");
  const runtimeId = await runtimeLineId(page, id!);

  await page.mouse.move(target.x, target.y, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByTestId("edge-count")).toHaveText("1");
  await expect(page.getByTestId("connect-intents")).toHaveText("1");
  await expect(lines).toHaveCount(1);
  await expect(lines).toHaveAttribute("data-line-id", id!);
  expect(
    await retained.evaluate(
      (element) =>
        element.isConnected &&
        document.querySelector("[data-snapline-type='connector-line']") ===
          element,
    ),
  ).toBe(true);
  expect(await runtimeLineId(page, id!)).toBe(runtimeId);
  await retained.dispose();
  await expect(path).toHaveCSS("stroke", "rgb(249, 115, 22)");
  await expect
    .poll(() => endpointError(path, connector(page, "b:input"), true))
    .toBeLessThan(2);
}

/** Reads a runtime identity through the fixture's real typed Engine query. */
async function runtimeLineId(page: Page, lineId: string): Promise<string> {
  const id = await page.evaluate((id) => {
    const fixture = (
      window as unknown as {
        __snaplineTest: { lineRuntimeId(lineId: string): string | undefined };
      }
    ).__snaplineTest;
    return fixture.lineRuntimeId(id);
  }, lineId);
  expect(id).toBeTruthy();
  return id!;
}

/** Checks keyed framework reconciliation through retained DOM and runtime identities. */
export async function verifyKeyedGraphIdentity(page: Page): Promise<void> {
  await page.getByTestId("add-edge").click();
  const svg = page.locator(lineSelector);
  await expect(svg).toHaveCount(1);
  const retainedLine = await svg.elementHandle();
  if (!retainedLine) throw new Error("Expected the mounted line SVG.");
  const lineId = (await svg.getAttribute("data-line-id"))!;
  const lineRuntimeId = await runtimeLineId(page, lineId);
  const firstNode = page.locator("[data-snapline-type='node']").filter({
    has: page.getByRole("heading", { name: "Node A", exact: true }),
  });
  const retainedNode = await firstNode.elementHandle();
  if (!retainedNode) throw new Error("Expected the mounted source node.");
  const nodeRuntimeId = await retainedNode.evaluate((element) =>
    (
      window as unknown as {
        __snaplineTest: { nodeRuntimeId(element: Element): string | undefined };
      }
    ).__snaplineTest.nodeRuntimeId(element),
  );
  expect(nodeRuntimeId).toBeTruthy();
  try {
    await page.getByRole("button", { name: "Data lines", exact: true }).click();
    await expect(svg.locator("path").first()).toHaveCSS(
      "stroke",
      "rgb(84, 84, 84)",
    );
    expect(
      await retainedLine.evaluate(
        (element) =>
          element.isConnected &&
          document.querySelector("[data-snapline-type='connector-line']") ===
            element,
      ),
    ).toBe(true);
    expect(await runtimeLineId(page, lineId)).toBe(lineRuntimeId);
    expect(await retainedNode.evaluate((element) => element.isConnected)).toBe(
      true,
    );
    expect(
      await retainedNode.evaluate((element) =>
        (
          window as unknown as {
            __snaplineTest: {
              nodeRuntimeId(element: Element): string | undefined;
            };
          }
        ).__snaplineTest.nodeRuntimeId(element),
      ),
    ).toBe(nodeRuntimeId);
    await page.getByTestId("show-node-c").click();
    await expect(
      page.getByRole("heading", { name: "Node C", exact: true }),
    ).toHaveCount(0);
    expect(await retainedNode.evaluate((element) => element.isConnected)).toBe(
      true,
    );
    expect(
      await retainedNode.evaluate((element) =>
        (
          window as unknown as {
            __snaplineTest: {
              nodeRuntimeId(element: Element): string | undefined;
            };
          }
        ).__snaplineTest.nodeRuntimeId(element),
      ),
    ).toBe(nodeRuntimeId);
  } finally {
    await retainedLine.dispose();
    await retainedNode.dispose();
  }
}
