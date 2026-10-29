"use client";
import { mountObject } from "@snap-engine/core/internal";
import {
  useEffect,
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
}

export function Background(
    {
      className,
      id = "sl-background",
      style,
      ...divProps
    }: BackgroundProps,
  ) {
    const engine = useSnapEngine();
    const elementRef = useRef<HTMLDivElement>(null);
    const parent = useRuntimeParent();

    const background = useObject(
      () => new BackgroundObject(engine, null),
    );
    useClientLayoutEffect(
      () =>
        mountObject(
          background,
          parent,
          () => {
            background.element = elementRef.current!;
            background.hydrate();
            return () => {
              background.detachElement();
            };
          },
          true,
          elementRef.current,
        ),
      [background, parent],
    );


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
  }
