import {
  createEffect,
  createRenderEffect,
  createSignal,
  onCleanup,
  onMount,
  Show,
  type JSX,
} from "solid-js";
import {
  createAttachment,
  useRuntimeParent,
} from "@snap-engine/core/internal/solid";
import {
  PlacementController,
  type PlacementConfig,
  type PlacementSnapshot,
} from "@snap-engine/snapline";
import { useNodeGraph } from "./NodeGraph";
export interface PlacementProps<T> {
  config: PlacementConfig<T>;
  cancelOnOutside?: boolean;
  cancelOnSecondaryButton?: boolean;
  cancelOnEscape?: boolean;
  children?: (snapshot: PlacementSnapshot<T>) => JSX.Element;
}

/** Connects native pointer/keyboard input to a Solid-rendered placement preview. */
export function Placement<T>(props: PlacementProps<T>): JSX.Element {
  const parent = useRuntimeParent();
  const controller = new PlacementController<T>(useNodeGraph(), props.config);
  const [snapshot, setSnapshot] = createSignal(controller.snapshot);
  createRenderEffect(() => {
    controller.config = props.config;
  });
  let host: HTMLDivElement | undefined;
  const element = (
    <Show when={snapshot().active}>
      <div
        ref={host}
        data-snapline-type="placement-preview"
        data-allowed={String(snapshot().allowed)}
        style={{
          position: "absolute",
          "pointer-events": "none",
          "transform-origin": "top left",
          visibility: "hidden",
          "will-change": "transform",
        }}
      >
        {props.children?.(snapshot())}
      </div>
    </Show>
  );
  createAttachment(
    controller,
    parent,
    () => null,
    () => controller.hydrate(),
  );
  onMount(() => {
    let previous = controller.snapshot;
    onCleanup(
      controller.subscribeSnapshot((next) => {
        if (
          previous.active !== next.active ||
          previous.payload !== next.payload ||
          previous.size?.width !== next.size?.width ||
          previous.size?.height !== next.size?.height ||
          (previous.position === null) !== (next.position === null)
        )
          setSnapshot(next);
        previous = next;
      }),
    );
    const move = (event: PointerEvent) => {
      if (controller.snapshot.active)
        controller.update({ x: event.clientX, y: event.clientY }, event);
    };
    const down = (event: PointerEvent) => {
      if (!controller.snapshot.active) return;
      if (event.button !== 0) {
        if (props.cancelOnSecondaryButton !== false) {
          event.preventDefault();
          controller.cancel("secondary-button", event);
        }
        return;
      }
      controller.update({ x: event.clientX, y: event.clientY }, event);
      if (controller.commit(event)) {
        event.preventDefault();
        event.stopPropagation();
      } else if (props.cancelOnOutside !== false)
        controller.cancel("outside", event);
    };
    const key = (event: KeyboardEvent) => {
      if (props.cancelOnEscape !== false && event.key === "Escape")
        controller.cancel("escape", event);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("keydown", key);
    onCleanup(() => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("keydown", key);
    });
  });
  createEffect(() => {
    void snapshot().active;
    onCleanup(
      controller.bindGeometryWriter((geometry) => {
        if (!host) return;
        host.style.visibility = geometry.visible ? "visible" : "hidden";
        host.style.transform = geometry.position
          ? `translate3d(${geometry.position.x}px, ${geometry.position.y}px, 0)`
          : "translate3d(0px, 0px, 0)";
        if (geometry.size) {
          host.style.width = `${geometry.size.width}px`;
          host.style.height = `${geometry.size.height}px`;
        }
        host.dataset.allowed = String(geometry.allowed);
      }),
    );
  });
  return element;
}
