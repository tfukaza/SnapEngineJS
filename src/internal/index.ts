import { observeHydration } from "../runtime-events";
export { observeHydration, observeContainer } from "../runtime-events";
export { createEventCallbackProxy } from "../util";
import type { CoreObject, Engine } from "../index";
export { parseTransformString } from "../util";

export type RuntimeParent = Engine | CoreObject;
type Retirement = { host: Element | null; finish(): void };
const retirements = new Map<CoreObject, Retirement>();

/** Releases removed hosts before a framework commit reuses their domain identities. @internal */
export function flushDetachedObjects(): void {
  for (const retirement of [...retirements.values()]) {
    if (retirement.host && !retirement.host.isConnected) retirement.finish();
  }
}

/**
 * Runs a committed resource while its enclosing object and Engine are active.
 * Handles child-first effects and teardown during setup without leaking the
 * cleanup returned by that setup. @internal
 */
export function observeActivation(
  parent: RuntimeParent,
  setup: () => void | (() => void),
): () => void {
  const engine = "engine" in parent ? parent.engine : parent;
  let mounted = true;
  let starting = false;
  let generation = 0;
  let cleanup: (() => void) | undefined;
  const release = () => {
    generation++;
    const dispose = cleanup;
    cleanup = undefined;
    dispose?.();
  };
  const refresh = () => {
    if (!mounted) return;
    if (!parent.hydrated || !engine.hydrated) {
      release();
      return;
    }
    if (starting || cleanup) return;
    const activation = generation;
    starting = true;
    try {
      engine.runCallback(() => {
        const dispose = setup() ?? (() => {});
        if (
          !mounted ||
          generation !== activation ||
          !parent.hydrated ||
          !engine.hydrated
        )
          dispose();
        else cleanup = dispose;
      }, "attachment");
    } finally {
      starting = false;
    }
  };
  const unsubscribe = observeHydration(parent, refresh);
  const unsubscribeEngine =
    parent === engine ? () => {} : observeHydration(engine, refresh);
  refresh();
  return () => {
    mounted = false;
    unsubscribe();
    unsubscribeEngine();
    release();
  };
}

/**
 * Binds an actual object from a native framework hook. Deferred destruction
 * permits effect replay; deactivation and DOM release happen synchronously.
 * @internal
 */
export function mountObject(
  object: CoreObject,
  parent: RuntimeParent,
  setup: () => void | (() => void),
  owned = true,
  host: Element | null = null,
): () => void {
  retirements.delete(object);
  flushDetachedObjects();
  const unmount = observeActivation(parent, () => {
    let dispose: (() => void) | void = undefined;
    try {
      dispose = setup();
      if (parent.hydrated && object.engine.hydrated && !object.destroyed)
        object.hydrate();
    } catch (error) {
      object.dehydrate();
      dispose?.();
      throw error;
    }
    return () => {
      object.dehydrate();
      dispose?.();
    };
  });
  return () => {
    unmount();
    if (!owned) return;
    const retirement: Retirement = {
      host,
      finish() {
        if (retirements.get(object) !== retirement) return;
        retirements.delete(object);
        object.destroy(false);
      },
    };
    retirements.set(object, retirement);
    queueMicrotask(retirement.finish);
  };
}
