"use client";
import { observeHydration } from "../internal";
import {
  createContext,
  forwardRef,
  useContext,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type HTMLAttributes,
  type ReactNode,
} from "react";
import { RuntimeParentContext } from "./internal";
import { Engine as CoreEngine, type EngineFailure } from "@snap-engine/core";
import { CollisionEngine } from "@snap-engine/core/collision";
import { DebugRenderer } from "@snap-engine/core/debug";

const useClientLayoutEffect =
  typeof window === "undefined" ? useEffect : useLayoutEffect;
export const EngineContext = createContext<CoreEngine | null>(null);

/** Provides the render-local Engine, which may still be awaiting activation. */
export function useSnapEngine(): CoreEngine {
  const engine = useContext(EngineContext);
  if (!engine)
    throw new Error("SnapEngine components must be rendered inside <Engine>.");
  return engine;
}

export interface EngineProps extends Omit<
  HTMLAttributes<HTMLDivElement>,
  "children"
> {
  children: ReactNode;
  debug?: boolean;
  autoHydrate?: boolean;
  ssr?: boolean;
  engine?: CoreEngine | null;
}

/** Renders the container universally and activates its browser runtime after commit. */
export const Engine = forwardRef<CoreEngine, EngineProps>(function Engine(
  {
    children,
    debug = false,
    autoHydrate = true,
    ssr = true,
    engine: providedEngine = null,
    id = "snap-canvas",
    style,
    ...props
  },
  ref,
) {
  const host = useRef<HTMLDivElement>(null);
  const instance = useRef<CoreEngine | null>(null);
  if (!instance.current) instance.current = providedEngine ?? new CoreEngine();
  const engine = instance.current;
  const [failure, setFailure] = useState<{
    reason: EngineFailure;
    height: number;
  } | null>(engine.failure ? { reason: engine.failure, height: 0 } : null);
  const generation = useRef(0);
  const initialSsr = useRef(ssr).current;
  const [ready, setReady] = useState(false);
  if (ssr !== initialSsr)
    throw new Error("Changing Engine.ssr requires remounting.");
  useImperativeHandle(ref, () => engine, [engine]);

  useClientLayoutEffect(() => {
    generation.current++;
    const unsubscribe = observeHydration(engine, () =>
      setReady(engine.hydrated),
    );
    if (!host.current || engine.failure) return unsubscribe;
    if (!engine.collisionEngine)
      engine.setCollisionEngine(new CollisionEngine());
    engine.assignDom(host.current, {
      renderFailure: (reason, contentHeight) =>
        setFailure({ reason, height: contentHeight }),
    });
    setReady(engine.hydrated);
    return () => {
      unsubscribe();
      const retired = ++generation.current;
      queueMicrotask(() => {
        if (retired === generation.current && !providedEngine) engine.destroy();
      });
    };
  }, [engine, providedEngine]);

  useClientLayoutEffect(() => {
    if (engine.failure) return;
    if (debug) engine.enableDebug(new DebugRenderer());
    else engine.disableDebug();
    if (autoHydrate) engine.hydrate();
  }, [engine, autoHydrate, debug]);

  return (
    <EngineContext.Provider value={engine}>
      <RuntimeParentContext.Provider value={engine}>
        <div
          {...props}
          id={id}
          ref={host}
          style={{
            height: "100%",
            overflow: "visible",
            position: "relative",
            ...style,
          }}
        >
          {failure ? (
            <div
              role="alert"
              style={{
                display: "grid",
                placeItems: "center",
                width: "100%",
                height: "100%",
                minHeight: failure.height || "1.5em",
              }}
            >
              Aw, Snap (Engine)
            </div>
          ) : initialSsr || ready ? (
            children
          ) : null}
        </div>
      </RuntimeParentContext.Provider>
    </EngineContext.Provider>
  );
});
