import { expect, test } from "@playwright/test";
import { repoRoot } from "../../shared/servers";
const probe = `/@fs${repoRoot}/tests/fixtures/shared/runtime-probe.ts`;

test("wheel bursts preserve their world anchor and respect zoom bounds", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator("#hydrated")).toHaveText("true");
  const canvas = (await page.locator("#snap-canvas").boundingBox())!;
  const point = { x: canvas.x + 700, y: canvas.y + 120 };
  const snapshot = () =>
    page.evaluate(
      async ({ url, point }) =>
        (await import(url)).cameraSnapshot(point.x, point.y),
      { url: probe, point },
    );
  const before = await snapshot();
  await page.mouse.move(point.x, point.y);
  await page.mouse.wheel(0, -300);
  await expect
    .poll(async () => (await snapshot()).zoom)
    .toBeGreaterThan(before.zoom);
  const zoomed = await snapshot();
  expect(zoomed.world.x).toBeCloseTo(before.world.x, 2);
  expect(zoomed.world.y).toBeCloseTo(before.world.y, 2);
  await page.mouse.wheel(0, -100000);
  await expect.poll(async () => (await snapshot()).zoom).toBe(3);
  await page.mouse.wheel(0, 100000);
  await expect.poll(async () => (await snapshot()).zoom).toBe(0.2);
});

test("native two-contact pinch hands back to a fresh pointer gesture after release", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator("#hydrated")).toHaveText("true");
  const canvas = (await page.locator("#snap-canvas").boundingBox())!;
  const y = canvas.y + 110;
  const x = canvas.x + 700;
  const snapshot = () =>
    page.evaluate(
      async (url) => (await import(url)).cameraSnapshot(0, 0),
      probe,
    );
  const before = await snapshot();
  const client = await page.context().newCDPSession(page);
  const touch = (left: number, right: number) => [
    { x: left, y, id: 1 },
    { x: right, y, id: 2 },
  ];
  let contactsActive = false;
  try {
    await client.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: touch(x - 40, x + 40),
    });
    contactsActive = true;
    // Native contacts arrive separately; establish the pinch before expanding it.
    await client.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: touch(x - 50, x + 50),
    });
    await page.evaluate(() => new Promise(requestAnimationFrame));
    await client.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: touch(x - 100, x + 100),
    });
    await expect
      .poll(async () => (await snapshot()).zoom)
      .toBeGreaterThan(before.zoom * 1.5);
    await client.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [{ x: x - 100, y, id: 1 }],
    });
    await client.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    contactsActive = false;
    const pinched = await snapshot();
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 50, y + 20, { steps: 2 });
    await page.mouse.up();
    await expect
      .poll(async () => (await snapshot()).center.x)
      .not.toBe(pinched.center.x);
    expect((await snapshot()).zoom).toBeCloseTo(pinched.zoom, 5);
  } finally {
    if (contactsActive)
      await client.send("Input.dispatchTouchEvent", {
        type: "touchCancel",
        touchPoints: [],
      });
    await client.detach();
  }
});
