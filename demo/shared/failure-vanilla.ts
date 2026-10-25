import { Engine } from "@snap-engine/core";
import {
  armFailure,
  armPendingStageFailure,
  mountFailureProbe,
} from "./failure-fixture";

const root = document.getElementById("failure-root")!;
const engines: Engine[] = [];

/** Builds a Vanilla-owned canvas with the same observable probe as the adapters. */
function mountCanvas(id: string): Engine {
  const host = document.createElement("div");
  host.id = id;
  host.style.cssText =
    "width:320px;height:240px;display:inline-block;vertical-align:top;margin-right:20px";
  host.innerHTML =
    '<button type="button" data-testid="drag-target" style="width:120px;height:80px;background:#ddd;touch-action:none">Drag here <output data-testid="frames">0</output> <output data-testid="pointers">0</output></button>';
  const parameters = new URLSearchParams(location.search);
  if (id === "failed-canvas" && parameters.has("intrinsic")) {
    host.style.height = "auto";
    host.style.padding = "20px";
    host.style.border = "3px solid";
    host.style.boxSizing =
      parameters.get("boxSizing") === "border-box"
        ? "border-box"
        : "content-box";
    const content = document.createElement("div");
    content.style.height = "100px";
    content.append(...host.childNodes);
    host.append(content);
  }
  root.appendChild(host);
  const engine = new Engine();
  engine.assignDom(host);
  engine.hydrate();
  let frames = 0;
  let pointers = 0;
  const target = host.querySelector<HTMLElement>(
    '[data-testid="drag-target"]',
  )!;
  const frameOutput = host.querySelector("[data-testid=frames]")!;
  const pointerOutput = host.querySelector("[data-testid=pointers]")!;
  mountFailureProbe(
    engine,
    target,
    () => {
      frameOutput.textContent = String(++frames);
    },
    () => {
      pointerOutput.textContent = String(++pointers);
    },
  );
  engines.push(engine);
  return engine;
}
const failed = mountCanvas("failed-canvas");
mountCanvas("healthy-canvas");
for (const source of ["stage", "frame", "drag", "animation"] as const) {
  const button = document.createElement("button");
  button.id = `fail-${source}`;
  button.textContent = `Fail ${source}`;
  button.addEventListener("click", () => armFailure(failed, source));
  root.before(button);
}
window.addEventListener(
  "pagehide",
  () => {
    for (const engine of engines) engine.destroy();
  },
  { once: true },
);

const pending = document.createElement("output");
pending.id = "pending-stage";
pending.textContent = "idle";
const block = document.createElement("button");
block.id = "block-stage";
block.textContent = "Block stage";
block.addEventListener("click", () =>
  armPendingStageFailure(failed, () => {
    pending.textContent = "pending";
  }),
);
root.before(block, pending);
