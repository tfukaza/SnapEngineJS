import { repoRoot } from "../../shared/servers";
import { expect, test } from "@playwright/test";

test("programmatic moves synchronously commit state and preserve keyed DOM", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator("#hydrated")).toHaveText("true");
  await page.evaluate(() =>
    Object.assign(window, {
      firstItem: document.querySelector('[data-snapsort-item-id="a"]'),
    }),
  );
  await page.locator("#move").click();
  await expect(page.locator("#immediate")).toHaveText("b,c,a");
  await expect(page.locator("#order")).toHaveText("b,c,a");
  expect(
    await page.evaluate(
      () =>
        (window as unknown as { firstItem: Element }).firstItem ===
        document.querySelector('[data-snapsort-item-id="a"]'),
    ),
  ).toBe(true);
});

test("keyboard sorting commits through framework state and cleans transient ghosts", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator("#hydrated")).toHaveText("true");
  const handle = page.getByRole("button", { name: "Move a", exact: true });
  await handle.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#drag-status")).not.toHaveText("idle");
  await page.keyboard.press("ArrowDown");
  await expect(page.locator("#drag-status")).toHaveText("target:1");
  await page.keyboard.press("Enter");
  await expect(page.locator("#order")).toHaveText("b,a,c");
  await expect(page.locator(".snapsort-ghost")).toHaveCount(0);
});

test("new items attach and become active before synchronous state updates return", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator("#hydrated")).toHaveText("true");
  await page.locator("#add").click();
  await expect(page.locator("#insertion")).toHaveText("true:true");
  await expect(page.locator("#order")).toHaveText("a,b,c,d");
});

test("pointer handles reorder and remove ghosts on drop", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#hydrated")).toHaveText("true");
  await page.locator("#lock").click();
  const first = (await page
    .getByRole("button", { name: "Move a", exact: true })
    .boundingBox())!;
  const last = (await page
    .getByRole("button", { name: "Move c", exact: true })
    .boundingBox())!;
  await page.mouse.move(first.x + first.width / 2, first.y + first.height / 2);
  await page.mouse.down();
  await page.mouse.move(last.x + last.width / 2, last.y + last.height, {
    steps: 12,
  });
  await expect(page.locator("#drag-status")).not.toHaveText("idle");
  await expect(page.locator(".snapsort-ghost")).toHaveCount(1);
  await page.mouse.up();
  await expect(page.locator("#order")).toHaveText("b,c,a");
  await expect(page.locator("[data-snapsort-item-id]")).toHaveText([
    "b",
    "c",
    "a",
  ]);
  await expect(page.locator(".snapsort-ghost")).toHaveCount(0);
});

for (const mode of ["euclidean", "insertion", "swap"])
  test(`${mode} cross-container commits attach replacement items synchronously`, async ({
    page,
  }) => {
    await page.goto(`/?suite=sort&mode=${mode}`);
    await expect(
      page.locator('[data-list="left"] [data-snapsort-item-id="a"]'),
    ).toBeVisible();
    await page.locator("#right").click();
    await expect(page.locator("#immediate")).toHaveText("true:true:right");
    await expect(
      page.locator('[data-list="left"] [data-snapsort-item-id="a"]'),
    ).toHaveCount(0);
    await expect(
      page.locator('[data-list="right"] [data-snapsort-item-id="a"]'),
    ).toHaveCount(1);
    await page.locator("#left").click();
    await expect(page.locator("#immediate")).toHaveText("true:true:left");
    await expect(
      page.locator('[data-list="right"] [data-snapsort-item-id="a"]'),
    ).toHaveCount(0);
    await expect(page.getByRole("alert")).toHaveCount(0);
  });

test("presentation snapshots retain the live ghost runtime attachment", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator("#hydrated")).toHaveText("true");
  await page.locator("#lock").click();
  const handle = page.getByRole("button", { name: "Move a", exact: true });
  await handle.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".snapsort-ghost")).toHaveCount(1);
  await page.evaluate(async (url) => {
    const { observeGhostMembership } = await import(url);
    const globals = window as unknown as {
      fixtureEngine: unknown;
      ghostObservation: { changes: number; stop(): void };
    };
    globals.ghostObservation = observeGhostMembership(globals.fixtureEngine);
    for (let update = 0; update < 10; update++) {
      document.getElementById("ghost-refresh")!.click();
      await new Promise(requestAnimationFrame);
    }
  }, `/@fs${repoRoot}/tests/fixtures/shared/ghost-observation.ts`);
  expect(
    await page.evaluate(
      () =>
        (window as unknown as { ghostObservation: { changes: number } })
          .ghostObservation.changes,
    ),
  ).toBe(0);
  await page.evaluate(() =>
    (
      window as unknown as { ghostObservation: { stop(): void } }
    ).ghostObservation.stop(),
  );
  await page.keyboard.press("Escape");
  await expect(page.locator(".snapsort-ghost")).toHaveCount(0);
  await expect(page.locator("#order")).toHaveText("a,b,c");
});
