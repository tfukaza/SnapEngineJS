import { verifyHistoryRestoration, verifyIncompleteHistory } from "./history";
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  verifyKeyedGraphIdentity,
  verifyLinePresentation,
  verifyLinePreview,
  verifyReconnectedLineMovement,
} from "./line-rendering";

const LINE = "[data-snapline-type='connector-line']";

async function centerOf(locator: Locator) {
  const box = await locator.boundingBox();
  expect(box).not.toBeNull();
  return { x: box!.x + box!.width / 2, y: box!.y + box!.height / 2 };
}

async function dragFromTo(
  page: Page,
  from: { x: number; y: number },
  to: { x: number; y: number },
) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 12 });
  await page.mouse.up();
}

function connectorOf(page: Page, nodeTitle: string, port: "input" | "output") {
  return page
    .locator("[data-snapline-type='node']")
    .filter({
      has: page.getByRole("heading", { name: nodeTitle, exact: true }),
    })
    .locator(`[data-snapline-name='${port}']`);
}

test.beforeEach(async ({ page }) => {
  await page.goto("/snapline-edges");
  await expect(connectorOf(page, "Node A", "output")).toBeVisible();
});

test("application line component switches presentation and retains geometry", async ({
  page,
}) => {
  await verifyLinePresentation(page);
});

test("reconnected input stays attached when either node moves", async ({
  page,
}) => {
  await verifyReconnectedLineMovement(page);
});

test("application line component renders previews through acceptance", async ({
  page,
}) => {
  await verifyLinePreview(page);
});

test("react: programmatic edge add renders a line with zero intents", async ({
  page,
}) => {
  await page.getByTestId("add-edge").click();
  await expect(page.locator(LINE)).toHaveCount(1);
  await expect(page.getByTestId("connect-intents")).toHaveText("0");
});

test("react: full input replaces via ONE atomic request", async ({ page }) => {
  await dragFromTo(
    page,
    await centerOf(connectorOf(page, "Node A", "output")),
    await centerOf(connectorOf(page, "Node B", "input")),
  );
  // A gesture connect emits exactly one intent and its line survives sync.
  await expect(page.getByTestId("connect-intents")).toHaveText("1");
  await expect(page.getByTestId("edge-count")).toHaveText("1");
  await expect(page.locator(LINE)).toHaveCount(1);
  await dragFromTo(
    page,
    await centerOf(connectorOf(page, "Node C", "output")),
    await centerOf(connectorOf(page, "Node B", "input")),
  );
  await expect(page.getByTestId("edge-count")).toHaveText("1");
  await expect(page.locator(LINE)).toHaveCount(1);
  await expect(page.getByTestId("intent-log")).toHaveText(
    "connect:a->b|replace:-a->b+c->b",
  );
});

test("keyed graph updates retain unaffected DOM and runtime objects", async ({
  page,
}) => {
  await verifyKeyedGraphIdentity(page);
});

test("application history restores geometry and deletion cascades in place", async ({
  page,
}) => {
  await verifyHistoryRestoration(page);
});

test("canceling an incomplete line leaves application history unchanged", async ({
  page,
}) => {
  await verifyIncompleteHistory(page);
});
