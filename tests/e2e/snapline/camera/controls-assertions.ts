import { expect, test, type Page } from "@playwright/test";

/** Waits for the public toolbar to observe an active camera and measured graph. */
async function openControls(page: Page, query = ""): Promise<void> {
  await page.goto(`/snapline-camera-controls${query}`);
  await page.evaluate(() => document.fonts.ready);
  await expect(
    page.getByRole("toolbar", { name: "Graph view", exact: true }),
  ).toHaveAttribute("data-ready", "true");
}

/** Copies the rendered node and viewport bounds after framework and camera updates. */
async function bounds(page: Page) {
  return page.locator("#camera-controls-demo").evaluate((canvas) => {
    const viewport = canvas.getBoundingClientRect();
    const nodes = [
      ...canvas.querySelectorAll('[data-snapline-type="node"]'),
    ].map((node) => {
      const rect = node.getBoundingClientRect();
      return {
        text: node.textContent,
        x: rect.x - viewport.x,
        y: rect.y - viewport.y,
        width: rect.width,
        height: rect.height,
      };
    });
    return { width: viewport.width, height: viewport.height, nodes };
  });
}

/** Verifies the actual fitted composition rather than reproducing controller arithmetic. */
async function expectCentered(page: Page, selectedOnly = false): Promise<void> {
  await expect
    .poll(async () => {
      const view = await bounds(page);
      const nodes = selectedOnly
        ? view.nodes.filter((node) => node.text === "Node A")
        : view.nodes;
      const left = Math.min(...nodes.map((node) => node.x));
      const top = Math.min(...nodes.map((node) => node.y));
      const right = Math.max(...nodes.map((node) => node.x + node.width));
      const bottom = Math.max(...nodes.map((node) => node.y + node.height));
      return Math.max(
        Math.abs((left + right) / 2 - view.width / 2),
        Math.abs((top + bottom) / 2 - view.height / 2),
      );
    })
    .toBeLessThan(1);
}

/** Exercises the same public component, headless commands, and presentation in both frameworks. */
export function cameraControlsTests(): void {
  test("server-rendered controls are present and disabled without JavaScript", async ({
    browser,
    baseURL,
  }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    try {
      const page = await context.newPage();
      await page.goto(`${baseURL}/ssr`);
      const toolbar = page.getByRole("toolbar", { name: "Saved graph view" });
      await expect(toolbar).toBeVisible();
      await expect(toolbar.getByRole("button")).toHaveCount(3);
      await expect(
        toolbar.getByRole("button", { name: "Zoom out", exact: true }),
      ).toBeDisabled();
      await expect(
        toolbar.getByRole("button", { name: "Zoom out", exact: true }),
      ).toHaveText("−");
      await expect(
        toolbar.getByRole("button", { name: "Fit all nodes" }),
      ).toBeDisabled();
      await expect(
        toolbar.getByRole("button", { name: "Zoom in", exact: true }),
      ).toBeDisabled();
      await expect(page.locator('[data-snapline-type="node"]')).toHaveCount(2);
    } finally {
      await context.close();
    }
  });

  test("SSR controls retain their markup through hydration and activate with the camera", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error" || /hydration/i.test(message.text()))
        errors.push(message.text());
    });
    await page.goto("/ssr");
    const toolbar = page.getByRole("toolbar", { name: "Saved graph view" });
    await expect(toolbar).toHaveAttribute("data-ready", "false");
    const retained = await toolbar.elementHandle();
    await page.waitForFunction(
      () =>
        typeof (window as unknown as { startHydration?: () => void })
          .startHydration === "function",
    );
    await page.evaluate(() =>
      (window as unknown as { startHydration(): void }).startHydration(),
    );
    await page.locator("#rerender").click();
    await expect(page.locator("#rerender")).toContainText("1");
    await expect(
      toolbar.getByRole("button", { name: "Zoom out", exact: true }),
    ).toBeDisabled();
    await page.locator("#activate").click();
    await expect(toolbar).toHaveAttribute("data-ready", "true");
    expect(
      await retained!.evaluate(
        (element) =>
          element ===
          document.querySelector('[data-snapline-type="camera-controls"]'),
      ),
    ).toBe(true);
    await toolbar
      .getByRole("button", { name: "Zoom out", exact: true })
      .click();
    await expect
      .poll(() =>
        page
          .locator("#snap-camera-control")
          .evaluate(
            (element) =>
              new DOMMatrixReadOnly(getComputedStyle(element).transform).a,
          ),
      )
      .toBeCloseTo(0.85, 5);
    await page.locator("#rerender").click();
    await expect(page.locator("#rerender")).toContainText("2");
    await expect
      .poll(() =>
        page
          .locator("#snap-camera-control")
          .evaluate(
            (element) =>
              new DOMMatrixReadOnly(getComputedStyle(element).transform).a,
          ),
      )
      .toBeCloseTo(0.85, 5);
    expect(errors).toEqual([]);
    await retained?.dispose();
  });

  test("defaults expose only native zoom buttons with keyboard activation", async ({
    page,
  }) => {
    await openControls(page, "?defaults=1");
    const toolbar = page.getByRole("toolbar", {
      name: "Graph view",
      exact: true,
    });
    await expect(toolbar.getByRole("button")).toHaveCount(2);
    const zoomOut = toolbar.getByRole("button", {
      name: "Zoom out",
      exact: true,
    });
    await zoomOut.focus();
    await page.keyboard.press("Enter");
    await expect
      .poll(async () =>
        Number(
          await page.getByTestId("camera-state").getAttribute("data-zoom"),
        ),
      )
      .toBeCloseTo(0.85, 5);
    const zoomIn = toolbar.getByRole("button", {
      name: "Zoom in",
      exact: true,
    });
    await zoomIn.focus();
    await page.keyboard.press("Space");
    await expect
      .poll(async () =>
        Number(
          await page.getByTestId("camera-state").getAttribute("data-zoom"),
        ),
      )
      .toBeCloseTo(1, 5);
  });

  test("fit uses current mounted geometry and selection without moving the toolbar", async ({
    page,
  }) => {
    await openControls(page);
    const toolbar = page.getByRole("toolbar", {
      name: "Graph view",
      exact: true,
    });
    const toolbarBefore = await toolbar.boundingBox();
    const selectionFit = toolbar.getByRole("button", {
      name: "Fit selected nodes",
    });
    await expect(selectionFit).toBeDisabled();
    await toolbar.getByRole("button", { name: "Fit all nodes" }).click();
    await expectCentered(page);
    await page.getByRole("button", { name: "Toggle extra node" }).click();
    await expect(page.locator('[data-snapline-type="node"]')).toHaveCount(3);
    await toolbar.getByRole("button", { name: "Fit all nodes" }).click();
    await expect
      .poll(async () =>
        Number(
          await page.getByTestId("camera-state").getAttribute("data-zoom"),
        ),
      )
      .toBeCloseTo(0.736, 5);
    await expectCentered(page);
    const fitted = await bounds(page);
    expect(Math.min(...fitted.nodes.map((node) => node.x))).toBeCloseTo(32, 1);
    expect(
      Math.max(...fitted.nodes.map((node) => node.x + node.width)),
    ).toBeCloseTo(768, 1);
    expect(await toolbar.boundingBox()).toEqual(toolbarBefore);

    await page.getByRole("button", { name: "Move node", exact: true }).click();
    await page.getByRole("button", { name: "Select first node" }).click();
    await expect(selectionFit).toBeEnabled();
    await page
      .getByRole("button", { name: "Resize node", exact: true })
      .click();
    await selectionFit.click();
    await expectCentered(page, true);
    await expect
      .poll(
        async () =>
          (await bounds(page)).nodes.find((node) => node.text === "Node A")
            ?.width,
      )
      .toBeCloseTo(240, 1);
    await page.getByRole("button", { name: "Clear selection" }).click();
    await expect(selectionFit).toBeDisabled();
  });

  test("a headless graph camera remains usable after its toolbar unmounts", async ({
    page,
  }) => {
    await openControls(page, "?custom=1");
    const toolbar = page.getByRole("toolbar", {
      name: "Graph view",
      exact: true,
    });
    await expect(
      toolbar.getByRole("button", { name: "Fit all nodes" }),
    ).toHaveText("Custom Fit all nodes");
    await page.getByRole("button", { name: "Toggle controls" }).click();
    await expect(toolbar).toHaveCount(0);
    await page.getByRole("button", { name: "Pan away" }).click();
    await page
      .getByRole("button", { name: "Fit from application", exact: true })
      .click();
    await expect(page.getByTestId("camera-state")).toHaveAttribute(
      "data-status",
      "completed",
    );
    await expectCentered(page);
    await page.getByRole("button", { name: "Pan away" }).click();
    await page.keyboard.press("f");
    await expectCentered(page);
    await page.getByRole("button", { name: "Toggle controls" }).click();
    await expect(toolbar).toHaveAttribute("data-ready", "true");
  });

  test("sibling toolbars share the queried headless camera and follow programmatic actions", async ({
    page,
  }) => {
    await openControls(page, "?shared=1");
    const first = page.getByRole("toolbar", {
      name: "Graph view",
      exact: true,
    });
    const second = page.getByRole("toolbar", {
      name: "Second graph view",
      exact: true,
    });
    await expect(second).toHaveAttribute("data-ready", "true");
    const firstZoomOut = first.getByRole("button", {
      name: "Zoom out",
      exact: true,
    });
    const secondZoomOut = second.getByRole("button", {
      name: "Zoom out",
      exact: true,
    });

    // Both siblings resolve the same owner; one toolbar reaches the shared minimum.
    for (let step = 0; step < 6; step++) {
      await firstZoomOut.click();
      await expect
        .poll(async () =>
          Number(
            await page.getByTestId("camera-state").getAttribute("data-zoom"),
          ),
        )
        .toBeCloseTo(Math.max(0.2, 1 - 0.15 * (step + 1)), 5);
    }
    await expect(firstZoomOut).toBeDisabled();
    await expect(secondZoomOut).toBeDisabled();
    await expect
      .poll(async () =>
        Number(
          await page.getByTestId("camera-state").getAttribute("data-zoom"),
        ),
      )
      .toBeCloseTo(0.2, 5);

    // An application command updates both queried presentations without a passed object.
    await page
      .getByRole("button", { name: "Fit from application", exact: true })
      .click();
    await expect(page.getByTestId("camera-state")).toHaveAttribute(
      "data-status",
      "completed",
    );
    await expect(firstZoomOut).toBeEnabled();
    await expect(secondZoomOut).toBeEnabled();
    await expectCentered(page);
    await second.getByRole("button", { name: "Zoom in", exact: true }).click();
    await expect
      .poll(async () =>
        Number(
          await page.getByTestId("camera-state").getAttribute("data-zoom"),
        ),
      )
      .toBeCloseTo(1.15, 5);
    await expect(first).toHaveAttribute("data-ready", "true");
    await expect(second).toHaveAttribute("data-ready", "true");
  });

  test("optional smooth fitting draws intermediate views and yields to external camera changes", async ({
    page,
  }) => {
    await openControls(page, "?inline=1");
    await page.getByRole("button", { name: "Smooth camera" }).click();
    await page.getByRole("button", { name: "Toggle extra node" }).click();
    const sample = await page.evaluateHandle(() => {
      const values: number[] = [];
      let frame = 0;
      const read = () => {
        const state = document.querySelector('[data-testid="camera-state"]');
        if (state?.getAttribute("data-animating") === "true")
          values.push(Number(state.getAttribute("data-zoom")));
        frame = requestAnimationFrame(read);
      };
      frame = requestAnimationFrame(read);
      return { values, stop: () => cancelAnimationFrame(frame) };
    });
    try {
      await page
        .getByRole("toolbar")
        .getByRole("button", { name: "Fit all nodes" })
        .click();
      await expect(page.getByTestId("camera-state")).toHaveAttribute(
        "data-status",
        "completed",
      );
      const values = await sample.evaluate((trace) => trace.values);
      expect(values.some((zoom) => zoom > 0.7361 && zoom < 0.9999)).toBe(true);
      await expectCentered(page);
    } finally {
      await sample.evaluate((trace) => trace.stop());
      await sample.dispose();
    }
    await page.getByRole("button", { name: "Pan away" }).click();
    await page
      .getByRole("toolbar")
      .getByRole("button", { name: "Fit all nodes" })
      .click();
    await expect(page.getByTestId("camera-state")).toHaveAttribute(
      "data-animating",
      "true",
    );
    await page.getByRole("button", { name: "Pan away" }).click();
    await expect(page.getByTestId("camera-state")).toHaveAttribute(
      "data-status",
      "cancelled",
    );
    await expect(page.getByTestId("camera-state")).toHaveAttribute(
      "data-animating",
      "false",
    );

    await page
      .getByRole("toolbar")
      .getByRole("button", { name: "Fit all nodes" })
      .click();
    await expect(page.getByTestId("camera-state")).toHaveAttribute(
      "data-animating",
      "true",
    );
    await page
      .locator("#camera-controls-demo")
      .hover({ position: { x: 400, y: 250 } });
    await page.keyboard.down("Control");
    try {
      await page.mouse.wheel(0, -180);
    } finally {
      await page.keyboard.up("Control");
    }
    await expect(page.getByTestId("camera-state")).toHaveAttribute(
      "data-status",
      "cancelled",
    );
    await expect(page.getByTestId("camera-state")).toHaveAttribute(
      "data-animating",
      "false",
    );
    await expect
      .poll(async () =>
        Number(
          await page.getByTestId("camera-state").getAttribute("data-zoom"),
        ),
      )
      .toBeGreaterThan(0.736);
    const stable = await page.evaluate(async () => {
      const camera = document.querySelector("#snap-camera-control")!;
      const expected = getComputedStyle(camera).transform;
      const samples: string[] = [];
      let started: number | null = null;
      await new Promise<void>((resolve) => {
        const sample = (timestamp: number) => {
          started ??= timestamp;
          samples.push(getComputedStyle(camera).transform);
          if (timestamp - started >= 300) resolve();
          else requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
      });
      return samples.every((sample) => sample === expected);
    });
    expect(stable).toBe(true);
  });

  test("reduced motion applies enabled smooth actions without intermediate views", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openControls(page);
    await page.getByRole("button", { name: "Smooth camera" }).click();
    await page.getByRole("button", { name: "Toggle extra node" }).click();
    const sample = await page.evaluateHandle(() => {
      let animated = false;
      const observer = new MutationObserver(() => {
        animated ||=
          document
            .querySelector('[data-testid="camera-state"]')
            ?.getAttribute("data-animating") === "true";
      });
      observer.observe(
        document.querySelector('[data-testid="camera-state"]')!,
        { attributes: true },
      );
      return { animated: () => animated, stop: () => observer.disconnect() };
    });
    try {
      await page
        .getByRole("toolbar")
        .getByRole("button", { name: "Fit all nodes" })
        .click();
      await expect(page.getByTestId("camera-state")).toHaveAttribute(
        "data-status",
        "completed",
      );
      await expectCentered(page);
      expect(await sample.evaluate((trace) => trace.animated())).toBe(false);
    } finally {
      await sample.evaluate((trace) => trace.stop());
      await sample.dispose();
    }
  });

  test("consumer CSS owns toolbar appearance while camera behavior remains available", async ({
    page,
  }) => {
    await openControls(page);
    await page.addStyleTag({
      content:
        '[data-snapline-type="camera-controls"] button { background:rgb(12,34,56);color:rgb(230,220,210);font-size:19px;border-radius:0;box-shadow:none; }',
    });
    const zoom = page
      .getByRole("toolbar")
      .getByRole("button", { name: "Zoom out", exact: true });
    await expect(zoom).toHaveCSS("background-color", "rgb(12, 34, 56)");
    await expect(zoom).toHaveCSS("color", "rgb(230, 220, 210)");
    await expect(zoom).toHaveCSS("font-size", "19px");
    await expect(zoom).toHaveCSS("box-shadow", "none");
    await zoom.click();
    await expect
      .poll(async () =>
        Number(
          await page.getByTestId("camera-state").getAttribute("data-zoom"),
        ),
      )
      .toBeCloseTo(0.85, 5);
  });

  test("toolbar pointer gestures and wheel input do not pan or zoom the graph", async ({
    page,
  }) => {
    await openControls(page);
    const camera = page.locator("#snap-camera-control");
    const initial = await camera.evaluate(
      (element) => getComputedStyle(element).transform,
    );
    const button = page
      .getByRole("toolbar")
      .getByRole("button", { name: "Zoom out", exact: true });
    const buttonBox = await button.boundingBox();
    const start = {
      x: buttonBox!.x + buttonBox!.width / 2,
      y: buttonBox!.y + buttonBox!.height / 2,
    };
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x - 70, start.y - 70, { steps: 8 });
    await page.mouse.up();
    await button.hover();
    await page.keyboard.down("Control");
    try {
      await page.mouse.wheel(0, -180);
    } finally {
      await page.keyboard.up("Control");
    }
    const unchanged = await camera.evaluate(async (element, expected) => {
      const samples: string[] = [];
      await new Promise<void>((resolve) => {
        const read = () => {
          samples.push(getComputedStyle(element).transform);
          if (samples.length === 4) resolve();
          else requestAnimationFrame(read);
        };
        requestAnimationFrame(read);
      });
      return samples.every((sample) => sample === expected);
    }, initial);
    expect(unchanged).toBe(true);
    await button.click();
    await expect
      .poll(async () =>
        Number(
          await page.getByTestId("camera-state").getAttribute("data-zoom"),
        ),
      )
      .toBeCloseTo(0.85, 5);
  });
}
