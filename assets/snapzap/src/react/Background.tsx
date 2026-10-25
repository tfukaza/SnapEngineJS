"use client";
import { mountObject } from "@snap-engine/core/internal";
import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  type HTMLAttributes,
} from "react";
import { Background as BackgroundObject } from "@snap-engine/snapzap";
import { useSnapEngine } from "@snap-engine/core/react";
import { useRuntimeParent, useObject } from "@snap-engine/core/internal/react";

const useClientLayoutEffect =
  typeof window === "undefined" ? useEffect : useLayoutEffect;

export interface BackgroundProps extends HTMLAttributes<HTMLDivElement> {
  backgroundObject?: BackgroundObject | null;
}

export const Background = forwardRef<BackgroundObject, BackgroundProps>(
  function Background(
    {
      backgroundObject: providedBackground = null,
      className,
      id = "sl-background",
      style,
      ...divProps
    },
    ref,
  ) {
    const engine = useSnapEngine();
    const elementRef = useRef<HTMLDivElement>(null);
    const parent = useRuntimeParent();

    const background = useObject(
      () => providedBackground ?? new BackgroundObject(engine, null),
    );
    useClientLayoutEffect(
      () =>
        mountObject(
          background,
          parent,
          () => {
            if (background.engine !== engine)
              throw new Error(
                "The injected Background belongs to another Engine.",
              );
            background.element = elementRef.current!;
            background.hydrate();
            return () => {
              background.detachElement();
            };
          },
          providedBackground == null,
          elementRef.current,
        ),
      [background, parent],
    );
    const activeBackground = background;

    useImperativeHandle(ref, () => activeBackground as BackgroundObject, [
      activeBackground,
    ]);

    return (
      <div
        {...divProps}
        id={id}
        className={className}
        ref={elementRef}
        style={{
          position: "absolute",
          inset: 0,
          backgroundSize: "40px 40px",
          backgroundColor: "#fff",
          backgroundImage:
            "radial-gradient(circle, #cccccc 2px, transparent 1px)",
          userSelect: "none",
          ...style,
        }}
      />
    );
  },
);
