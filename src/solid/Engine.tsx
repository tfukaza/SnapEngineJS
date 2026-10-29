import {
  createContext,
  createEffect,
  createSignal,
  mergeProps,
  onCleanup,
  onMount,
  Show,
  splitProps,
  useContext,
  type JSX,
} from "solid-js";
import { Engine as CoreEngine, type EngineFailure } from "../index";
import { CollisionEngine } from "../collision";
import { DebugRenderer } from "../debug";
import { observeHydration } from "../internal";
import { RuntimeParentContext } from "./internal";

export const EngineContext = createContext<CoreEngine>();

/** Returns this component's Engine, including before activation. */
export function useSnapEngine(): CoreEngine {
  const engine = useContext(EngineContext);
  if (!engine)
    throw new Error("SnapEngine components must be rendered inside <Engine>.");
  return engine;
}

export interface EngineProps extends Omit<
  JSX.HTMLAttributes<HTMLDivElement>,
  "ref" | "style"
> {
  style?: JSX.CSSProperties;
  debug?: boolean;
  autoHydrate?: boolean;
  ssr?: boolean;
  engine?: CoreEngine | null;
  ref?: (engine: CoreEngine) => void;
}

/** Provides inert server state and activates the browser runtime after mounting. */
export function Engine(input: EngineProps): JSX.Element {
  const props = mergeProps(
    { debug: false, autoHydrate: true, ssr: true, id: "snap-canvas" },
    input,
  );
  const [local, attributes] = splitProps(props, [
    "children",
    "style",
    "debug",
    "autoHydrate",
    "ssr",
    "engine",
    "ref",
  ]);
  const supplied = local.engine;
  const engine = supplied ?? new CoreEngine();
  const initialSsr = local.ssr;
  let host!: HTMLDivElement;
  const [mounted, setMounted] = createSignal(false);
  const [ready, setReady] = createSignal(false);
  const [failure, setFailure] = createSignal<{
    reason: EngineFailure;
    height: number;
  } | null>(engine.failure ? { reason: engine.failure, height: 0 } : null);
  local.ref?.(engine);
  onCleanup(() => {
    if (!supplied) engine.destroy();
  });
  onMount(() => {
    const stop = observeHydration(engine, () => setReady(engine.hydrated));
    onCleanup(stop);
    if (!engine.failure) {
      if (!engine.collisionEngine)
        engine.setCollisionEngine(new CollisionEngine());
      engine.assignDom(host, {
        renderFailure: (reason, height) => setFailure({ reason, height }),
      });
    }
    setReady(engine.hydrated);
    setMounted(true);
  });
  createEffect(() => {
    if (local.ssr !== initialSsr || local.engine !== supplied)
      throw new Error(
        "Changing Engine.ssr or Engine.engine requires remounting.",
      );
    if (!mounted() || engine.failure) return;
    if (local.debug) engine.enableDebug(new DebugRenderer());
    else engine.disableDebug();
    if (local.autoHydrate) engine.hydrate();
  });
  return (
    <EngineContext.Provider value={engine}>
      <RuntimeParentContext.Provider value={engine}>
        <div
          {...attributes}
          ref={host}
          style={{
            height: "100%",
            overflow: "visible",
            position: "relative",
            ...local.style,
          }}
        >
          <Show
            when={!failure()}
            fallback={
              <div
                role="alert"
                style={{
                  display: "grid",
                  "place-items": "center",
                  width: "100%",
                  height: "100%",
                  "min-height": failure()?.height
                    ? `${failure()!.height}px`
                    : "1.5em",
                }}
              >
                Aw, Snap (Engine)
              </div>
            }
          >
            <Show when={initialSsr || ready()}>{local.children}</Show>
          </Show>
        </div>
      </RuntimeParentContext.Provider>
    </EngineContext.Provider>
  );
}
