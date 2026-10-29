import { getContext } from "svelte";
import type { Engine } from "../engine";

/** Returns the nearest render-local Engine, including before browser activation. */
export function useSnapEngine(): Engine {
  const engine = getContext<Engine>("engine");
  if (!engine)
    throw new Error("SnapEngine consumers must be rendered inside <Engine>.");
  return engine;
}
