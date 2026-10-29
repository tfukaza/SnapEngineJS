import { isServer } from "solid-js/web";
import {
  createContext,
  createEffect,
  onCleanup,
  untrack,
  useContext,
} from "solid-js";
import { mountObject, type RuntimeParent } from "../internal";
import type { CoreObject } from "../index";

export const RuntimeParentContext = createContext<RuntimeParent>();

/** Returns the actual enclosing runtime object, including during SSR. */
export function useRuntimeParent(): RuntimeParent {
  const parent = useContext(RuntimeParentContext);
  if (!parent)
    throw new Error("SnapEngine components must be rendered inside <Engine>.");
  return parent;
}

/** Attaches after Solid inserts DOM, before a synchronous batch commit returns. */
export function createAttachment(
  object: CoreObject,
  parent: RuntimeParent,
  host: () => Element | null,
  setup: () => void | (() => void),
  owned = true,
): void {
  if (isServer) return;
  createEffect(() => {
    const element = host();
    const dispose = untrack(() =>
      mountObject(object, parent, setup, owned, element),
    );
    onCleanup(dispose);
  });
}
