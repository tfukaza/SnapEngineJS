import { expect, test, type Locator, type Page } from "@playwright/test";
import { writeJson } from "../../shared/artifacts";
import { nextFrame, waitForAnimations } from "../../shared/frames";
import { coreImportPath } from "../../shared/servers";
import type { Container as SortContainer } from "@snap-engine/snapsort";

type ConsoleEntry = {
  type: string;
  text: string;
};

type DragSample = {
  step: number;
  spacerCount: number;
  defaultSpacerCount: number;
  frameworkGhostCount: number;
  adapterOwnedGhostCount: number;
  answerChildOrder: string[];
  bankChildOrder: string[];
  draggedParentClass: string | null;
  spacerParentClass: string | null;
  answerTexts: string[];
  bankTexts: string[];
};

async function gotoDemo(page: Page) {
  await page.goto("/?demo=snapsort_duolingo", { waitUntil: "networkidle" });
  await page.locator(".game-demo").scrollIntoViewIfNeeded();
  await expect(page.locator(".answer-box")).toBeVisible();
  await expect(page.locator(".tile-bank")).toBeVisible();
}

/** Fixes word dimensions so wrapping is independent of platform font metrics. */
async function calibrateWrappedWords(page: Page) {
  await page.addStyleTag({
    content: `
    .answer-box {
      width: 300px !important;
      padding: 0 !important;
      border: 0 !important;
      gap: 8px 10px !important;
      align-content: flex-start !important;
    }
    .answer-box > .snapsort-item {
      height: 40px !important;
      min-width: 0 !important;
      flex: none !important;
      margin: 0 !important;
      padding: 0 !important;
    }
    .answer-box > [data-snapsort-item-id="tile-5"] { width: 140px !important; }
    .answer-box > [data-snapsort-item-id="tile-0"],
    .answer-box > [data-snapsort-item-id="tile-1"] { width: 100px !important; }
    .answer-box > [data-snapsort-item-id="tile-2"] { width: 20px !important; }
    .answer-box > [data-snapsort-item-id="tile-3"] { width: 80px !important; }
    .answer-box .tile {
      width: 100% !important;
      height: 40px !important;
      min-width: 0 !important;
      padding: 0 !important;
      box-sizing: border-box !important;
      overflow: hidden;
    }
  `,
  });
}

function tileIn(container: Locator, text: string) {
  return container.locator(".snapsort-item").filter({ hasText: text }).first();
}

async function tileTexts(container: Locator) {
  return container
    .locator(".tile")
    .evaluateAll((nodes) =>
      nodes.map((node) => node.textContent?.trim().replace(/\s+/g, " ") ?? ""),
    );
}

async function rect(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error("Expected locator to have a bounding box.");
  return box;
}

function center(box: { x: number; y: number; width: number; height: number }) {
  return {
    x: box.x + box.width / 2,
    y: box.y + box.height / 2,
  };
}

async function collectSample(page: Page, step: number): Promise<DragSample> {
  return page.evaluate((step) => {
    const textList = (selector: string) =>
      [...document.querySelectorAll(`${selector} .tile`)].map(
        (node) => node.textContent?.trim().replace(/\s+/g, " ") ?? "",
      );
    const childOrder = (selector: string) =>
      [...(document.querySelector(selector)?.children ?? [])].map((node) => {
        if (node.id === "spacer") return "#spacer";
        if (node.classList.contains("tile-ghost")) return ".tile-ghost";
        return node.textContent?.trim().replace(/\s+/g, " ") ?? "";
      });
    const active = document.querySelector(".snapsort-item[style*='absolute']");
    const spacer = document.querySelector("#spacer, .tile-ghost");
    const defaultSpacerCount = document.querySelectorAll("#spacer").length;
    const frameworkGhostCount = document.querySelectorAll(".tile-ghost").length;
    // `id="spacer"` is now a universal ghost-entry marker (both core-created
    // and adapter-rendered ghosts carry it, post unified-entries redesign) --
    // `data-snapsort-ghost-entry` is the authoritative "the Svelte adapter
    // itself rendered this, not a raw core-inserted default" signal.
    const adapterOwnedGhostCount = document.querySelectorAll(
      "[data-snapsort-ghost-entry]",
    ).length;
    // `id="spacer"` is the universal ghost-PLACEMENT marker post
    // unified-entries redesign (every ghost carries it, default or
    // adapter-rendered) -- `.tile-ghost` is now a separate, nested
    // CONTENT-level marker (the adapter's ghost entry is a wrapper div with
    // `id="spacer"` containing the consumer's `.tile-ghost` button), not an
    // alternate placement marker as it was pre-redesign. So placement count
    // is `defaultSpacerCount` alone; summing it with the nested content
    // marker would double-count one ghost as two.
    const spacerCount = defaultSpacerCount;
    return {
      step,
      spacerCount,
      defaultSpacerCount,
      frameworkGhostCount,
      adapterOwnedGhostCount,
      answerChildOrder: childOrder(".answer-box"),
      bankChildOrder: childOrder(".tile-bank"),
      draggedParentClass: active?.parentElement?.className ?? null,
      spacerParentClass: spacer?.parentElement?.className ?? null,
      answerTexts: textList(".answer-box"),
      bankTexts: textList(".tile-bank"),
    };
  }, step);
}

async function dragTileToContainer(
  page: Page,
  source: Locator,
  targetContainer: Locator,
  options: { steps?: number; xOffset?: number; yOffset?: number } = {},
) {
  const sourceBox = await rect(source);
  const targetBox = await rect(targetContainer);
  const start = center(sourceBox);
  const end = {
    x: targetBox.x + targetBox.width / 2 + (options.xOffset ?? 0),
    y: targetBox.y + targetBox.height / 2 + (options.yOffset ?? 0),
  };
  const steps = options.steps ?? 36;
  const samples: DragSample[] = [];

  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x, start.y - 6);

  for (let step = 1; step <= steps; step++) {
    const t = step / steps;
    await page.mouse.move(
      start.x + (end.x - start.x) * t,
      start.y + (end.y - start.y) * t,
    );
    await nextFrame(page);
    samples.push(await collectSample(page, step));
  }

  await page.mouse.up();
  await waitForAnimations(page);
  return samples;
}

async function dragTileToLiveTile(
  page: Page,
  source: Locator,
  target: Locator,
  options: { steps?: number; xOffset?: number; yOffset?: number } = {},
) {
  const sourceBox = await rect(source);
  const start = center(sourceBox);
  const steps = options.steps ?? 36;
  const samples: DragSample[] = [];

  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + 6, start.y);
  await waitForAnimations(page);

  const targetBox = await rect(target);
  const targetCenter = center(targetBox);
  const end = {
    x: targetCenter.x + (options.xOffset ?? 0),
    y: targetCenter.y + (options.yOffset ?? 0),
  };

  for (let step = 1; step <= steps; step++) {
    const t = step / steps;
    await page.mouse.move(
      start.x + (end.x - start.x) * t,
      start.y + (end.y - start.y) * t,
    );
    await nextFrame(page);
    samples.push(await collectSample(page, step));
  }

  await page.mouse.up();
  await waitForAnimations(page);
  return samples;
}

function installConsoleCapture(page: Page, entries: ConsoleEntry[]) {
  const pageErrors: string[] = [];
  page.on("console", (message) => {
    entries.push({ type: message.type(), text: message.text() });
  });
  page.on("pageerror", (error) => {
    pageErrors.push(error.stack ?? error.message);
  });
  return pageErrors;
}

async function expectCleanConsole(
  consoleEntries: ConsoleEntry[],
  pageErrors: string[],
  outputPath: string,
  extra: Record<string, unknown> = {},
) {
  await writeJson(outputPath, {
    consoleEntries,
    pageErrors,
    ...extra,
  });

  expect(pageErrors, "page should not throw").toHaveLength(0);
  expect(
    consoleEntries.filter((entry) =>
      /Element is not set|DOM is not assigned|cannot write to DOM|Unhandled|TypeError|ReferenceError/i.test(
        entry.text,
      ),
    ),
    "SnapSort should not warn about unassigned DOM or crash",
  ).toHaveLength(0);
}

test.describe("SnapSort Kiokun sentence builder demo", () => {
  test("keeps a stationary progressive target stable while nested growth moves its sibling @layout", async ({
    page,
  }) => {
    await gotoDemo(page);
    await calibrateWrappedWords(page);
    await page.addStyleTag({
      content: `
      [data-snapsort-item-id="tile-4"] { width: 280px !important; height: 40px !important; }
      [data-snapsort-item-id="tile-4"] .tile { width: 100%; height: 40px; box-sizing: border-box; }
    `,
    });
    const answer = page.locator(".answer-box");
    const bank = page.locator(".tile-bank");
    for (const id of ["tile-5", "tile-0", "tile-1", "tile-2"]) {
      await bank.locator(`[data-snapsort-item-id="${id}"] button`).click();
      await waitForAnimations(page);
    }
    const initialBank = await rect(bank);
    const answerBox = await rect(answer);
    const source = await rect(bank.locator('[data-snapsort-item-id="tile-4"]'));
    await page.mouse.move(source.x + 20, source.y + 10);
    await page.mouse.down();
    await page.mouse.move(source.x + 28, source.y + 18);
    await nextFrame(page);
    const endpoint = { x: answerBox.x + 20, y: answerBox.y + 106 };
    const sampler = await answer.evaluateHandle((element, endpoint) => {
      const frames: string[][] = [];
      let atEndpoint = false;
      const onMove = (event: PointerEvent) => {
        if (
          Math.abs(event.clientX - endpoint.x) < 1 &&
          Math.abs(event.clientY - endpoint.y) < 1
        ) {
          atEndpoint = true;
        }
      };
      const sample = () => {
        if (atEndpoint)
          frames.push(
            [...element.children].flatMap((child) => {
              if (child.hasAttribute("data-snapsort-ghost-entry"))
                return ["ghost"];
              const id = child.getAttribute("data-snapsort-item-id");
              return id ? [id] : [];
            }),
          );
        frameId = requestAnimationFrame(sample);
      };
      let frameId = requestAnimationFrame(sample);
      document.addEventListener("pointermove", onMove);
      return {
        frames,
        /** Releases the frame sampler and endpoint listener after this check. */
        stop() {
          cancelAnimationFrame(frameId);
          document.removeEventListener("pointermove", onMove);
        },
      };
    }, endpoint);
    let frames: string[][];
    try {
      await page.mouse.move(endpoint.x, endpoint.y, { steps: 20 });
      await expect(
        answer.locator('[data-snapsort-ghost-entry="target-spacer"]'),
      ).toHaveCount(1);
      const expectedBankY =
        initialBank.y + (await rect(answer)).height - answerBox.height;
      expect(expectedBankY).toBeGreaterThan(initialBank.y + 10);
      await expect
        .poll(async () => (await rect(bank)).y)
        .toBeCloseTo(expectedBankY, 1);
      await nextFrame(page);
      await nextFrame(page);
      frames = await sampler.evaluate((recording) => recording.frames);
    } finally {
      await sampler.evaluate((recording) => recording.stop());
      await sampler.dispose();
    }
    const expectedOrder = ["tile-5", "tile-0", "tile-1", "tile-2", "ghost"];
    const firstAppend = frames.findIndex(
      (frame) => JSON.stringify(frame) === JSON.stringify(expectedOrder),
    );
    expect(firstAppend).toBeGreaterThanOrEqual(0);
    expect(frames.length - firstAppend).toBeGreaterThanOrEqual(2);
    for (const frame of frames.slice(firstAppend)) {
      expect(frame).toEqual(["tile-5", "tile-0", "tile-1", "tile-2", "ghost"]);
    }
    await page.mouse.up();
    await waitForAnimations(page);
    await expect
      .poll(() =>
        answer
          .locator(":scope > [data-snapsort-item-id]")
          .evaluateAll((elements) =>
            elements.map((element) =>
              element.getAttribute("data-snapsort-item-id"),
            ),
          ),
      )
      .toEqual(["tile-5", "tile-0", "tile-1", "tile-2", "tile-4"]);
    await expect(answer.locator("[data-snapsort-ghost-entry]")).toHaveCount(0);
  });

  test("wraps unequal progressive group ghosts individually @layout", async ({
    page,
  }) => {
    await page.goto("/?demo=drop_snap_nested", { waitUntil: "networkidle" });
    const cell = page.locator(".demo-cell", {
      has: page.getByRole("heading", { name: "Vertical Column", exact: true }),
    });
    const root = cell.locator(".snapsort-container").first();
    await root.scrollIntoViewIfNeeded();
    await root.evaluate((element) =>
      element.setAttribute("data-progressive-group", ""),
    );
    await page.addStyleTag({
      content: `
      [data-progressive-group] {
        display: flex !important; flex-flow: row wrap !important;
        width: 300px !important; min-height: 200px !important;
        padding: 0 !important; border: 0 !important;
        gap: 8px 10px !important; align-content: flex-start !important;
      }
      [data-progressive-group] > .snapsort-item {
        box-sizing: border-box !important; height: 40px !important;
        min-width: 0 !important; flex: none !important;
        padding: 0 !important; margin: 0 !important;
      }
      [data-progressive-group] > [data-snapsort-item-id="vertical-1"],
      [data-progressive-group] > [data-snapsort-item-id="vertical-4"] { width: 100px !important; }
      [data-progressive-group] > [data-snapsort-item-id="vertical-2"] { width: 140px !important; }
      [data-progressive-group] > [data-snapsort-item-id="vertical-3"] { width: 80px !important; }
    `,
    });
    await root.locator('[data-snapsort-item-id="vertical-2"]').click();
    await root
      .locator('[data-snapsort-item-id="vertical-3"]')
      .click({ modifiers: ["Meta"] });
    const selectedIds = await page.evaluate(async (importPath) => {
      const { GlobalManager } = await import(importPath);
      const containers: SortContainer[] =
        GlobalManager.getInstance().data.dragAndDropContainers;
      const root = containers.find((container) =>
        container.element?.hasAttribute("data-progressive-group"),
      );
      if (!root) throw new Error("Expected the multi-select container.");
      root.mode = "progressive";
      root.direction = "row";
      return root.itemOrderedList
        .filter((item) => item.selected)
        .map((item) => item.itemId);
    }, coreImportPath);
    expect(selectedIds).toEqual(["vertical-2", "vertical-3"]);
    const rootBox = await rect(root);
    const source = await rect(
      root.locator('[data-snapsort-item-id="vertical-3"]'),
    );
    const start = center(source);
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x + 8, start.y + 8);
    await nextFrame(page);
    await page.mouse.move(start.x, rootBox.y + 148, { steps: 20 });
    await waitForAnimations(page);
    const ghosts = root.locator('[data-snapsort-ghost-entry="target-spacer"]');
    await expect(ghosts).toHaveCount(2);
    const first = await rect(ghosts.nth(0));
    const second = await rect(ghosts.nth(1));
    expect(first.width).toBeCloseTo(140, 1);
    expect(second.width).toBeCloseTo(80, 1);
    expect(first.x).toBeCloseTo(rootBox.x, 1);
    expect(first.y).toBeCloseTo(rootBox.y + 48, 1);
    expect(second.x).toBeCloseTo(rootBox.x + 150, 1);
    expect(second.y).toBeCloseTo(first.y, 1);
    await page.mouse.up();
    await waitForAnimations(page);
    await expect
      .poll(() =>
        root
          .locator(":scope > [data-snapsort-item-id]")
          .evaluateAll((elements) =>
            elements.map((element) =>
              element.getAttribute("data-snapsort-item-id"),
            ),
          ),
      )
      .toEqual(["vertical-1", "vertical-4", "vertical-2", "vertical-3"]);
    await expect(ghosts).toHaveCount(0);
  });

  for (const sourceRow of ["first", "second"] as const) {
    test(`reaches before-last and final slots from the ${sourceRow} row @layout`, async ({
      page,
    }) => {
      await gotoDemo(page);
      await calibrateWrappedWords(page);
      const answer = page.locator(".answer-box");
      const bank = page.locator(".tile-bank");
      const initialIds =
        sourceRow === "first"
          ? ["tile-5", "tile-0", "tile-1", "tile-2"]
          : ["tile-0", "tile-1", "tile-5", "tile-2"];
      for (const id of initialIds) {
        await bank.locator(`[data-snapsort-item-id="${id}"] button`).click();
        await waitForAnimations(page);
      }

      const source = answer.locator('[data-snapsort-item-id="tile-5"]');
      const answerBox = await rect(answer);
      const initialSource = await rect(source);
      expect(answerBox.width).toBeCloseTo(300, 1);
      expect(initialSource.width).toBeCloseTo(140, 1);
      expect(initialSource.y - answerBox.y).toBeCloseTo(
        sourceRow === "first" ? 0 : 48,
        1,
      );

      /** Reads retained flow entries while the dragged original is absolute. */
      async function ghostOrder() {
        return answer.evaluate((element) =>
          [...element.children].flatMap((child) => {
            if (child.hasAttribute("data-snapsort-ghost-entry"))
              return ["ghost"];
            const id = child.getAttribute("data-snapsort-item-id");
            return id && id !== "tile-5" ? [id] : [];
          }),
        );
      }

      /** Reads committed application identities after a completed or cancelled drag. */
      async function itemOrder() {
        return answer
          .locator(":scope > [data-snapsort-item-id]")
          .evaluateAll((elements) =>
            elements.map((element) =>
              element.getAttribute("data-snapsort-item-id"),
            ),
          );
      }

      let activePointerId = 0;

      /** Grabs off-center and moves the dragged rectangle to the requested visual line. */
      async function beginDrag(line: number, main = 20) {
        const box = await rect(source);
        const start = { x: box.x + 20, y: box.y + 20 };
        await page.mouse.move(start.x, start.y);
        await source.evaluate((element) => {
          element.addEventListener(
            "pointerdown",
            (event) => {
              element.setAttribute(
                "data-test-pointer-id",
                String((event as PointerEvent).pointerId),
              );
            },
            { once: true },
          );
        });
        await page.mouse.down();
        activePointerId = Number(
          await source.getAttribute("data-test-pointer-id"),
        );
        await page.mouse.move(start.x + 6, start.y);
        await nextFrame(page);
        await page.mouse.move(
          answerBox.x + main,
          answerBox.y + line * 48 + 20,
          {
            steps: 18,
          },
        );
        await waitForAnimations(page);
      }

      const retainedIds = ["tile-0", "tile-1", "tile-2"];
      const appendedIds = [...retainedIds, "tile-5"];
      await beginDrag(1);
      await expect.poll(ghostOrder).toEqual([...retainedIds, "ghost"]);
      await expect(answer.locator("[data-snapsort-ghost-entry]")).toHaveCount(
        1,
      );
      await page.mouse.up();
      await waitForAnimations(page);
      await expect.poll(itemOrder).toEqual(appendedIds);

      await beginDrag(0, 231);
      await expect
        .poll(ghostOrder)
        .toEqual(["tile-0", "tile-1", "ghost", "tile-2"]);
      await page.mouse.up();
      await waitForAnimations(page);
      await expect
        .poll(itemOrder)
        .toEqual(["tile-0", "tile-1", "tile-5", "tile-2"]);

      await beginDrag(1);
      await expect.poll(ghostOrder).toEqual([...retainedIds, "ghost"]);
      await page.mouse.up();
      await waitForAnimations(page);
      await expect.poll(itemOrder).toEqual(appendedIds);

      await beginDrag(0);
      await expect.poll(ghostOrder).toEqual(["ghost", ...retainedIds]);
      await page.evaluate((pointerId) => {
        document.dispatchEvent(
          new PointerEvent("pointercancel", {
            pointerId,
            pointerType: "mouse",
            bubbles: true,
          }),
        );
      }, activePointerId);
      await page.mouse.up();
      await waitForAnimations(page);
      await expect.poll(itemOrder).toEqual(appendedIds);

      await beginDrag(0);
      await expect.poll(ghostOrder).toEqual(["ghost", ...retainedIds]);
      await page.mouse.up();
      await waitForAnimations(page);
      await expect.poll(itemOrder).toEqual(["tile-5", ...retainedIds]);

      await beginDrag(1);
      await expect.poll(ghostOrder).toEqual([...retainedIds, "ghost"]);
      await page.mouse.up();
      await waitForAnimations(page);
      await expect.poll(itemOrder).toEqual(appendedIds);
      await expect(page.locator("[data-snapsort-ghost-entry]")).toHaveCount(0);
      const lastRetained = answer.locator('[data-snapsort-item-id="tile-2"]');
      expect((await rect(lastRetained)).y).toBeCloseTo(answerBox.y, 1);
      expect((await rect(source)).y).toBeCloseTo(answerBox.y + 48, 1);
    });
  }

  test("click moves tiles between bank and answer without DOM warnings", async ({
    page,
  }, testInfo) => {
    const consoleEntries: ConsoleEntry[] = [];
    const pageErrors = installConsoleCapture(page, consoleEntries);
    await gotoDemo(page);

    const answer = page.locator(".answer-box");
    const bank = page.locator(".tile-bank");

    await bank.getByRole("button", { name: "私" }).click();
    await bank.getByRole("button", { name: "は" }).click();
    await expect(answer.locator(".tile")).toHaveText(["私", "は"]);

    await answer.getByRole("button", { name: "私" }).click();
    await expect(answer.locator(".tile")).toHaveText(["は"]);
    await expect(bank.locator(".tile").filter({ hasText: "私" })).toHaveCount(
      1,
    );

    await expectCleanConsole(
      consoleEntries,
      pageErrors,
      testInfo.outputPath("click-move-console.json"),
      {
        answerTexts: await tileTexts(answer),
        bankTexts: await tileTexts(bank),
      },
    );
  });

  test("drags a tile from bank to answer with a framework-owned ghost", async ({
    page,
  }, testInfo) => {
    const consoleEntries: ConsoleEntry[] = [];
    const pageErrors = installConsoleCapture(page, consoleEntries);
    await gotoDemo(page);

    const answer = page.locator(".answer-box");
    const bank = page.locator(".tile-bank");
    const source = tileIn(bank, "毎朝");
    const samples = await dragTileToContainer(page, source, answer);

    await writeJson(testInfo.outputPath("bank-to-answer-before-assert.json"), {
      samples,
      answerTexts: await tileTexts(answer),
      bankTexts: await tileTexts(bank),
    });
    await expect(answer.locator(".tile")).toContainText(["毎朝"]);
    expect(
      samples.some(
        (sample) =>
          sample.spacerCount === 1 &&
          sample.frameworkGhostCount === 1 &&
          sample.adapterOwnedGhostCount === 1 &&
          sample.spacerParentClass?.includes("answer-box"),
      ),
      "framework-owned ghost should render under the answer container",
    ).toBe(true);

    await expectCleanConsole(
      consoleEntries,
      pageErrors,
      testInfo.outputPath("bank-to-answer-drag-console.json"),
      { samples },
    );
  });

  test("handles releasing immediately after a fast cross-container drag", async ({
    page,
  }, testInfo) => {
    const consoleEntries: ConsoleEntry[] = [];
    const pageErrors = installConsoleCapture(page, consoleEntries);
    await gotoDemo(page);

    const answer = page.locator(".answer-box");
    const bank = page.locator(".tile-bank");
    const source = tileIn(bank, "毎朝");
    const sourceBox = await rect(source);
    const targetBox = await rect(answer);
    const start = center(sourceBox);
    const end = center(targetBox);

    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x + 8, start.y);
    await waitForAnimations(page);
    await page.mouse.move(end.x, end.y);
    await page.mouse.up();
    await waitForAnimations(page);

    await expect(answer.locator(".tile")).toContainText(["毎朝"]);
    await expectCleanConsole(
      consoleEntries,
      pageErrors,
      testInfo.outputPath("fast-release-cross-container-console.json"),
      {
        answerTexts: await tileTexts(answer),
        bankTexts: await tileTexts(bank),
      },
    );
  });

  test("drags a selected tile back to the bank with a framework-owned ghost", async ({
    page,
  }, testInfo) => {
    const consoleEntries: ConsoleEntry[] = [];
    const pageErrors = installConsoleCapture(page, consoleEntries);
    await gotoDemo(page);

    const answer = page.locator(".answer-box");
    const bank = page.locator(".tile-bank");
    await bank.getByRole("button", { name: "私" }).click();
    await bank.getByRole("button", { name: "は" }).click();
    await expect(answer.locator(".tile")).toHaveText(["私", "は"]);
    await waitForAnimations(page);

    const source = tileIn(answer, "私");
    const samples = await dragTileToContainer(page, source, bank, {
      yOffset: -10,
    });

    await expect(answer.locator(".tile")).toHaveText(["は"]);
    await expect(bank.locator(".tile").filter({ hasText: "私" })).toHaveCount(
      1,
    );
    expect(
      samples.some(
        (sample) =>
          sample.spacerCount === 1 &&
          sample.frameworkGhostCount === 1 &&
          sample.adapterOwnedGhostCount === 1 &&
          sample.spacerParentClass?.includes("tile-bank"),
      ),
      "framework-owned ghost should render under the bank container",
    ).toBe(true);

    await expectCleanConsole(
      consoleEntries,
      pageErrors,
      testInfo.outputPath("answer-to-bank-drag-console.json"),
      { samples },
    );
  });

  test("reorders a non-last answer tile without dropping it at the end", async ({
    page,
  }, testInfo) => {
    const consoleEntries: ConsoleEntry[] = [];
    const pageErrors = installConsoleCapture(page, consoleEntries);
    await gotoDemo(page);

    const answer = page.locator(".answer-box");
    const bank = page.locator(".tile-bank");
    for (const text of ["私", "は", "毎朝", "水"]) {
      await bank.getByRole("button", { name: text }).click();
    }
    await expect(answer.locator(".tile")).toHaveText([
      "私",
      "は",
      "毎朝",
      "水",
    ]);

    const source = tileIn(answer, "は");
    const target = tileIn(answer, "水");
    const samples = await dragTileToLiveTile(page, source, target, {
      xOffset: -36,
    });

    await writeJson(
      testInfo.outputPath("same-container-non-last-before-assert.json"),
      {
        samples,
        answerTexts: await tileTexts(answer),
        bankTexts: await tileTexts(bank),
      },
    );
    await expect(answer.locator(".tile")).toHaveText([
      "私",
      "毎朝",
      "は",
      "水",
    ]);
    await expectCleanConsole(
      consoleEntries,
      pageErrors,
      testInfo.outputPath("same-container-non-last-reorder-console.json"),
      {
        samples,
        answerTexts: await tileTexts(answer),
        bankTexts: await tileTexts(bank),
      },
    );
  });
});
