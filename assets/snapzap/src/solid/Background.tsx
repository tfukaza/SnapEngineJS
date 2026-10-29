import { mergeProps, splitProps, type JSX } from "solid-js";
import { Background as BackgroundObject } from "@snap-engine/snapzap";
import { useSnapEngine } from "@snap-engine/core/solid";
import {
  createAttachment,
  useRuntimeParent,
} from "@snap-engine/core/internal/solid";

export interface BackgroundProps extends Omit<
  JSX.HTMLAttributes<HTMLDivElement>,
  "style" | "ref"
> {
  style?: JSX.CSSProperties;
}

/** Renders a camera-following background with framework-owned DOM. */
export function Background(input: BackgroundProps): JSX.Element {
  const [local, attributes] = splitProps(
    mergeProps({ id: "sl-background" }, input),
    ["style"],
  );
  const background = new BackgroundObject(useSnapEngine(), null);
  const parent = useRuntimeParent();
  let host!: HTMLDivElement;
  const element = (
    <div
      {...attributes}
      ref={host}
      style={{
        position: "absolute",
        inset: 0,
        "background-size": "40px 40px",
        "background-color": "#fff",
        "background-image":
          "radial-gradient(circle, #cccccc 2px, transparent 1px)",
        "user-select": "none",
        ...local.style,
      }}
    />
  );
  createAttachment(
    background,
    parent,
    () => host,
    () => {
      background.element = host;
      background.hydrate();
      return () => background.detachElement();
    },
  );
  return element;
}
