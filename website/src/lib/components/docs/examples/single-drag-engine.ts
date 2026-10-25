import { onDestroy } from "svelte";
import { Engine } from "@snap-engine/core";
import { drag } from "@snap-engine/core/gestures";

/** Configures the examples' oldest-drag replacement policy before assets attach. */
export function createSingleDragEngine(): Engine {
  const engine = new Engine();
  engine.subscribeEvent("containerAssigned", "example-input", () => {
    engine.input.use(drag({ maxSimultaneousDrags: 1 }));
  });
  onDestroy(() => {
    queueMicrotask(() => engine.destroy());
  });
  return engine;
}
