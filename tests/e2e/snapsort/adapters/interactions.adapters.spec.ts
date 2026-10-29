import { expect, test, type Page } from "@playwright/test";
import { waitForAnimations } from "../../shared/frames";
import { repoRoot } from "../../shared/servers";
import type { CardFrame } from "../../../fixtures/shared/sort-frame-sampler";

const card = (page: Page, id: string) =>
  page.getByRole("button", { name: `Card ${id}`, exact: true });

/** Uses a bounded native pointer trajectory without adding settling delays. */
async function dragCard(
  page: Page,
  source: string,
  target: string,
  before = false,
) {
  const start = (await card(page, source).boundingBox())!;
  const end = (await card(page, target).boundingBox())!;
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(
    end.x + end.width / 2,
    end.y + (before ? 3 : end.height - 3),
    { steps: 6 },
  );
  await page.mouse.up();
}

/** Waits for the adapter's first visible collection before issuing commands. */
async function open(page: Page, options = "") {
  await page.goto(`/?suite=interaction${options}`);
  await expect(card(page, "a")).toBeVisible();
}

test("imperative removal releases membership and the same domain ID can be inserted again", async ({
  page,
}) => {
  await open(page);
  await page.locator("#remove-a").click();
  await expect(page.locator("#command-result")).toHaveText("true");
  await expect(page.locator("#scenario-order")).toHaveText("b,c,d");
  await expect(card(page, "a")).toHaveCount(0);
  expect(
    await page.evaluate(async (url) => {
      const { activeCardIds } = await import(url);
      return activeCardIds(
        (window as unknown as { fixtureEngine: unknown }).fixtureEngine,
      );
    }, `/@fs${repoRoot}/tests/fixtures/shared/sort-query.ts`),
  ).not.toContain("a");
  await page.locator("#restore-a").click();
  await expect(page.locator("#scenario-order")).toHaveText("a,b,c,d");
  expect(
    await page.evaluate(async (url) => {
      const { activeCardIds } = await import(url);
      return activeCardIds(
        (window as unknown as { fixtureEngine: unknown }).fixtureEngine,
      );
    }, `/@fs${repoRoot}/tests/fixtures/shared/sort-query.ts`),
  ).toEqual(["a", "b", "c", "d"]);
  await dragCard(page, "a", "d");
  await expect(page.locator("#scenario-order")).toHaveText("b,c,d,a");
});

test("back-to-back drags use the newly committed order without stale placeholders", async ({
  page,
}) => {
  await open(page);
  await dragCard(page, "a", "d");
  await expect(page.locator("#scenario-order")).toHaveText("b,c,d,a");
  await dragCard(page, "a", "b", true);
  await expect(page.locator("#scenario-order")).toHaveText("a,b,c,d");
  await expect(page.locator(".snapsort-ghost")).toHaveCount(0);
  await expect(page.locator("[data-snapsort-item-id]")).toHaveText([
    "a",
    "b",
    "c",
    "d",
  ]);
});

test("removing the list during a pointer drag releases capture and permits the next drag", async ({
  page,
}) => {
  await open(page);
  const start = (await card(page, "a").boundingBox())!;
  await page.mouse.move(start.x + 30, start.y + 20);
  await page.mouse.down();
  await page.mouse.move(start.x + 30, start.y + 100, { steps: 5 });
  await expect(page.locator(".snapsort-ghost")).toHaveCount(1);
  await page
    .locator("#toggle-list")
    .evaluate((element: HTMLButtonElement) => element.click());
  await page.mouse.up();
  await expect(page.locator(".snapsort-ghost")).toHaveCount(0);
  await page.locator("#toggle-list").click();
  await expect(card(page, "a")).toBeVisible();
  await dragCard(page, "a", "d");
  await expect(page.locator("#scenario-order")).toHaveText("b,c,d,a");
});

for (const direction of ["down", "up"] as const)
  test(`imperative ${direction} reorder interpolates retained cards without blank frames`, async ({
    page,
  }) => {
    await open(page, "&animated");
    if (direction === "up") {
      await page.locator("#move-end").click();
      await expect(page.locator("#scenario-order")).toHaveText("b,c,d,a");
      await waitForAnimations(page);
    }
    await page.evaluate(async (url) => {
      const { sampleCards } = await import(url);
      Object.assign(window, { cardSampler: sampleCards() });
    }, `/@fs${repoRoot}/tests/fixtures/shared/sort-frame-sampler.ts`);
    let frames: CardFrame[][] = [];
    try {
      await page
        .locator(direction === "down" ? "#move-end" : "#move-start")
        .click();
      await expect(page.locator("#scenario-order")).toHaveText(
        direction === "down" ? "b,c,d,a" : "a,b,c,d",
      );
      await waitForAnimations(page);
    } finally {
      frames = await page.evaluate(() =>
        (
          window as unknown as { cardSampler: { stop(): CardFrame[][] } }
        ).cardSampler.stop(),
      );
    }
    expect(frames.length).toBeGreaterThan(2);
    expect(
      frames
        .flat()
        .every(
          (frame) =>
            frame.retained &&
            frame.visible &&
            frame.width > 0 &&
            frame.height > 0,
        ),
    ).toBe(true);
    const positions = frames.map(
      (frame) => frame.find((card) => card.id === "b")!.y,
    );
    const first = positions[0];
    const last = positions.at(-1)!;
    expect(Math.abs(last - first)).toBeGreaterThan(30);
    expect(
      positions.every(
        (y) => y >= Math.min(first, last) - 1 && y <= Math.max(first, last) + 1,
      ),
    ).toBe(true);
    expect(
      positions.some(
        (y) => y > Math.min(first, last) + 1 && y < Math.max(first, last) - 1,
      ),
    ).toBe(true);
  });

for (const mode of ["euclidean", "progressive"] as const)
  test(`variable-sized wrapped cards preserve authored dimensions across rows in ${mode} mode`, async ({
    page,
  }) => {
    await open(page, `&wrapped&mode=${mode}`);
    const sizes = await page
      .locator("[data-snapsort-item-id]")
      .evaluateAll((elements) =>
        Object.fromEntries(
          elements.map((element) => {
            const box = element.getBoundingClientRect();
            return [
              element.getAttribute("data-snapsort-item-id"),
              { width: box.width, height: box.height },
            ];
          }),
        ),
      );
    const first = (await card(page, "a").boundingBox())!;
    const last = (await card(page, "f").boundingBox())!;
    expect(last.y).toBeGreaterThan(first.y + first.height);
    await dragCard(page, "f", "a", true);
    await expect(page.locator("#scenario-order")).toHaveText("f,a,b,c,d,e");
    await waitForAnimations(page);
    const after = await page
      .locator("[data-snapsort-item-id]")
      .evaluateAll((elements) =>
        Object.fromEntries(
          elements.map((element) => {
            const box = element.getBoundingClientRect();
            return [
              element.getAttribute("data-snapsort-item-id"),
              { width: box.width, height: box.height },
            ];
          }),
        ),
      );
    expect(after).toEqual(sizes);
    await expect(page.locator(".snapsort-ghost")).toHaveCount(0);
  });

for (const zoomed of [false, true])
  test(`nested sorting preserves its graph node and camera${zoomed ? " after zoom" : ""}`, async ({
    page,
  }) => {
    await open(page, "&nested");
    if (zoomed) {
      const canvas = (await page.locator("#snap-canvas").boundingBox())!;
      await page.mouse.move(canvas.x + 700, canvas.y + 500);
      await page.mouse.wheel(0, 250);
      await expect
        .poll(() =>
          page
            .locator("#snap-camera-control")
            .evaluate(
              (element) => new DOMMatrix(getComputedStyle(element).transform).a,
            ),
        )
        .toBeLessThan(0.99);
    }
    const node = page.locator('[data-snapline-type="node"]');
    const nodeBefore = (await node.boundingBox())!;
    const camera = await page
      .locator("#snap-camera-control")
      .getAttribute("style");
    await dragCard(page, "a", "d");
    await expect(page.locator("#scenario-order")).toHaveText("b,c,d,a");
    expect(await node.boundingBox()).toEqual(nodeBefore);
    expect(
      await page.locator("#snap-camera-control").getAttribute("style"),
    ).toBe(camera);
    const itemBefore = (await card(page, "b").boundingBox())!;
    const header = (await page.getByTestId("node-handle").boundingBox())!;
    await page.mouse.move(header.x + 30, header.y + 15);
    await page.mouse.down();
    await page.mouse.move(header.x + 90, header.y + 55, { steps: 6 });
    await page.mouse.up();
    await expect
      .poll(async () => (await node.boundingBox())!.x)
      .toBeGreaterThan(nodeBefore.x + 40);
    const movedNode = (await node.boundingBox())!;
    const movedItem = (await card(page, "b").boundingBox())!;
    expect(movedItem.x - movedNode.x).toBeCloseTo(
      itemBefore.x - nodeBefore.x,
      1,
    );
    expect(movedItem.y - movedNode.y).toBeCloseTo(
      itemBefore.y - nodeBefore.y,
      1,
    );
    await expect(page.locator("#scenario-order")).toHaveText("b,c,d,a");
  });
