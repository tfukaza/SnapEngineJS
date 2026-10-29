import { expect, test } from "@playwright/test";

test("server markup hydrates in place and activates manually", async ({
  page,
  request,
}) => {
  const response = await request.get("/ssr?manual=true");
  expect(response.ok()).toBe(true);
  expect(await response.text()).toContain('data-snapline-type="node"');
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.goto("/ssr?manual=true");
  await expect(page.locator("#hydrated")).toHaveText("true");
  await expect(
    page.locator('[data-snapline-part="line-path"]'),
  ).toHaveAttribute("d", /^M/);
  expect(
    await page.evaluate(
      () =>
        (window as unknown as { beforeHydration: Element }).beforeHydration ===
        document.querySelector('[data-snapline-type="node"]'),
    ),
  ).toBe(true);
  expect(
    await page.evaluate(() => {
      const previous = window as unknown as {
        beforePath: Element;
        beforePathData: string;
      };
      const path = document.querySelector('[data-snapline-part="line-path"]');
      return (
        path === previous.beforePath &&
        path?.getAttribute("d") === previous.beforePathData
      );
    }),
  ).toBe(true);
  await page.locator("#activate").click();
  await expect(
    page.locator('[data-snapline-type="camera-controls"]'),
  ).toHaveAttribute("data-ready", "true");
  expect(errors).toEqual([]);
  await expect(page.getByRole("alert")).toHaveCount(0);
});

for (const manual of [false, true])
  test(`client-only Engine supports ${manual ? "manual" : "automatic"} activation`, async ({
    page,
    request,
  }) => {
    const html = await (
      await request.get(`/ssr?client=true&manual=${manual}`)
    ).text();
    expect(html).not.toContain('data-snapline-type="node"');
    await page.goto(`/ssr?client=true&manual=${manual}`);
    await expect(page.locator("#hydrated")).toHaveText("true");
    if (manual) {
      await expect(page.locator('[data-snapline-type="node"]')).toHaveCount(0);
      await page.locator("#activate").click();
    }
    await expect(page.locator('[data-snapline-type="node"]')).toHaveCount(2);
    await expect(
      page.locator('[data-snapline-type="camera-controls"]'),
    ).toHaveAttribute("data-ready", "true");
  });

test("owned Engine teardown permits a clean interactive remount", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await expect(
    page.locator('[data-snapline-type="camera-controls"]'),
  ).toHaveAttribute("data-ready", "true");
  await page.evaluate(() =>
    Object.assign(window, {
      retiredEngine: (window as unknown as { fixtureEngine: object })
        .fixtureEngine,
    }),
  );
  await page.locator("#toggle").click();
  expect(
    await page.evaluate(() => {
      const engine = (
        window as unknown as {
          retiredEngine: {
            hydrate(): void;
            hydrated: boolean;
            containerElement: Element | null;
          };
        }
      ).retiredEngine;
      try {
        engine.hydrate();
        return "reactivated";
      } catch (error) {
        return String(error);
      }
    }),
  ).toContain("Engine is destroyed");
  await expect(page.locator('[data-snapline-type="node"]')).toHaveCount(0);
  await page.locator("#toggle").click();
  await expect(
    page.locator('[data-snapline-type="camera-controls"]'),
  ).toHaveAttribute("data-ready", "true");
  await page.locator("#move").click();
  await expect(page.locator("#order")).toHaveText("b,c,a");
  expect(errors).toEqual([]);
});
