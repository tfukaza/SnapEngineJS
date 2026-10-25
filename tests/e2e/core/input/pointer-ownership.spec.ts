import { expect, test } from "@playwright/test";
import { coreImportPath } from "../../shared/servers";

// Use real mouse input and native pointer capture. Unit tests cover synthetic
// cancellation/error permutations; this suite verifies browser delivery.
test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.evaluate(async (moduleUrl) => {
    const { Engine, ElementObject } = await import(moduleUrl);
    const { drag } = await import(moduleUrl.replace(/index\.ts$/, "gestures.ts"));
    const host = document.createElement("section");
    host.style.cssText =
      "all:initial;position:fixed;inset:0;margin:0;max-width:none;z-index:99999;background:white";
    host.innerHTML =
      '<div id="source" style="position:absolute;left:20px;top:20px;width:100px;height:100px">source</div><div id="destination" style="position:absolute;left:150px;top:20px;width:100px;height:100px">destination</div><output id="events"></output>';
    document.body.append(host);
    const engine = new Engine();
    engine.assignDom(host);
    engine.hydrate();
    engine.input.use(drag());
    const source = new ElementObject(engine);
    const destination = new ElementObject(engine);
    source.hydrate();
    destination.hydrate();
    const sourceElement = host.querySelector<HTMLElement>("#source")!;
    const destinationElement = host.querySelector<HTMLElement>("#destination")!;
    engine.input.registerObjectElement(source, sourceElement);
    engine.input.registerObjectElement(destination, destinationElement);
    const events: string[] = [];
    const record = (value: string) => {
      events.push(value);
      host.querySelector("output")!.textContent = JSON.stringify(events);
    };
    source.event.input.dragStart = ({
      handoffTo,
    }: {
      handoffTo: (object: unknown) => void;
    }) => {
      record("source:start");
      handoffTo(destination);
    };
    source.event.input.drag = () => record("source:drag");
    destination.event.input.drag = () => record("destination:drag");
    destination.event.input.dragEnd = ({ cancelled }: { cancelled: boolean }) =>
      record(`destination:end:${cancelled}`);
    destinationElement.addEventListener("gotpointercapture", () =>
      record("destination:captured"),
    );
    destinationElement.addEventListener("lostpointercapture", () =>
      record("destination:released"),
    );
    // Expose a user-level cancellation action, not a synthetic pointer event.
    const cancel = document.createElement("button");
    cancel.id = "cancel-owner";
    cancel.textContent = "Unregister owner";
    cancel.onclick = () => engine.input.unregisterObjectElement(destination);
    host.append(cancel);
    const restore = document.createElement("button");
    restore.id = "restore-owner";
    restore.textContent = "Restore owner";
    restore.onclick = () =>
      engine.input.registerObjectElement(destination, destinationElement);
    host.append(restore);
  }, coreImportPath);
});

test("handoff captures the native pointer and delivers release outside both owners", async ({
  page,
}) => {
  await page.mouse.move(60, 60);
  await page.mouse.down();
  await page.mouse.move(70, 60);
  await page.mouse.move(500, 400);
  await expect(page.locator("#events")).toContainText("destination:captured");
  await page.mouse.up();
  await expect(page.locator("#events")).toContainText("destination:end:false");
  await expect(page.locator("#events")).toContainText("destination:released");
  const events = JSON.parse(
    await page.locator("#events").innerText(),
  ) as string[];
  expect(events.filter((event) => event.startsWith("destination:end"))).toEqual(
    ["destination:end:false"],
  );
  expect(events).not.toContain("source:drag");
});

test("unregistering the captured owner cancels once and permits another drag", async ({
  page,
}) => {
  await page.mouse.move(160, 60);
  await page.mouse.down();
  await page.mouse.move(170, 60);
  await page.mouse.move(180, 60);
  await expect(page.locator("#events")).toContainText("destination:captured");
  await page
    .locator("#cancel-owner")
    .evaluate((button: HTMLButtonElement) => button.click());
  await page.mouse.up();
  await expect(page.locator("#events")).toContainText("destination:end:true");
  await expect(page.locator("#events")).toContainText("destination:released");
  await page
    .locator("#restore-owner")
    .evaluate((button: HTMLButtonElement) => button.click());
  await page.mouse.move(160, 60);
  await page.mouse.down();
  await page.mouse.move(180, 60);
  await page.mouse.move(500, 400);
  await page.mouse.up();
  await expect(page.locator("#events")).toContainText("destination:end:false");
  const events = JSON.parse(
    await page.locator("#events").innerText(),
  ) as string[];
  expect(events.filter((event) => event.startsWith("destination:end"))).toEqual(
    ["destination:end:true", "destination:end:false"],
  );
});
