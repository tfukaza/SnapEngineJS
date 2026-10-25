import { getContext, setContext } from "svelte";
import type { Engine } from "../engine";
import type { RuntimeParent } from "../internal";

const runtimeParentKey = Symbol("snap-runtime-parent");

/** Returns the enclosing object, or the Engine, without requiring activation. @internal */
export function getRuntimeParent(): RuntimeParent {
  const parent =
    getContext<RuntimeParent | undefined>(runtimeParentKey) ??
    getContext<Engine | undefined>("engine");
  if (!parent)
    throw new Error("SnapEngine components must be rendered inside <Engine>.");
  return parent;
}

/** Provides the actual inert object to descendant component initializers. @internal */
export function provideRuntimeParent(parent: RuntimeParent): void {
  setContext(runtimeParentKey, parent);
}
