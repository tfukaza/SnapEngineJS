import { isServer } from "solid-js/web";
import {
  createEffect,
  createMemo,
  onCleanup,
  splitProps,
  type JSX,
} from "solid-js";
import { edgesToCss } from "@snap-engine/core/geometry";
import {
  stockInsertionMarkerRectOptions,
  type GhostState,
  type InsertionMarkerRectOptions,
} from "@snap-engine/snapsort";
import {
  ghostOverlayKind,
  ghostRenderRect,
} from "../internal/ghost-presentation";
export interface GhostProps extends Omit<
  JSX.HTMLAttributes<HTMLDivElement>,
  "style"
> {
  style?: JSX.CSSProperties;
  ghost: GhostState;
  insertionMarker?: InsertionMarkerRectOptions;
}

/** Renders transient drag UI without transferring structural DOM ownership. */
export function Ghost(props: GhostProps): JSX.Element {
  const [local, attributes] = splitProps(props, [
    "ghost",
    "insertionMarker",
    "style",
    "class",
    "ref",
  ]);
  let host!: HTMLDivElement;
  const ghostItem = createMemo(() => local.ghost.ghostItem);
  const rect = createMemo(() =>
    ghostRenderRect(
      local.ghost,
      local.insertionMarker ?? stockInsertionMarkerRectOptions,
    ),
  );
  const overlay = () => ghostOverlayKind(local.ghost) !== undefined;
  const marker = () => local.ghost.type === "insertion-marker";
  const element = (
    <div
      id="spacer"
      {...attributes}
      ref={(value) => {
        host = value;
        if (typeof local.ref === "function") local.ref(value);
      }}
      class={`snapsort-ghost ${local.class ?? ""}`.trim()}
      data-snapsort-ghost={ghostOverlayKind(local.ghost)}
      data-snapsort-ghost-entry={local.ghost.type}
      data-snapsort-ghost-item-count={local.ghost.items.length}
      style={{
        "box-sizing": "border-box",
        background: marker() ? "currentColor" : undefined,
        border: marker() ? "0" : undefined,
        "border-radius": marker() ? "999px" : undefined,
        color: marker() ? "rgb(37, 99, 235)" : undefined,
        height: `${rect().height}px`,
        width: `${rect().width}px`,
        left: overlay() ? `${rect().x}px` : undefined,
        top: overlay() ? `${rect().y}px` : undefined,
        margin: overlay()
          ? "0"
          : edgesToCss(
              (
                local.ghost.original.dragSnapshot?.box ??
                local.ghost.original.box
              ).margin,
            ),
        "pointer-events": overlay() ? "none" : undefined,
        position: overlay() ? "absolute" : undefined,
        "z-index": overlay() ? 1000 : undefined,
        ...local.style,
      }}
    />
  );
  createEffect(() => {
    if (isServer) return;
    const item = ghostItem();
    item.element = host;
    item.hydrate();
    onCleanup(() => item.detachElement(host));
  });
  return element;
}
