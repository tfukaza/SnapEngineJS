import { expect, test } from "@playwright/test";

test("an abandoned React subtree publishes no live assets to an already active Engine", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/ssr?auto");
  await page.waitForFunction(
    () => typeof (window as any).startHydration === "function",
  );
  await page.evaluate(() => (window as any).startHydration());
  await expect(page.locator("#camera-ready")).toHaveText("ready");
  await page.locator("#suspend-assets").click();
  await expect(page.locator("#suspended-assets")).toHaveText("Pending");
  await page.locator("#inspect-abandoned").click();
  await expect(page.locator("#abandoned-report")).toHaveText(
    JSON.stringify({ attempted: true, nodes: 0, items: 0 }),
  );
  await page.locator("#inspect-item").click();
  await expect(page.locator("#item-report")).toContainText('"active":true');
  expect(errors).toEqual([]);
});
