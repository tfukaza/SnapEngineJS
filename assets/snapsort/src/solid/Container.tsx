import {
  batch,
  createContext,
  createRenderEffect,
  splitProps,
  useContext,
  type JSX,
} from "solid-js";
import { flushDetachedObjects } from "@snap-engine/core/internal";
import {
  createAttachment,
  RuntimeParentContext,
  useRuntimeParent,
} from "@snap-engine/core/internal/solid";
import { useSnapEngine } from "@snap-engine/core/solid";
import {
  Container as ContainerObject,
  type ContainerConfig,
  type ItemMetadata,
  type SnapSortAdapter,
} from "@snap-engine/snapsort";

export const ContainerObjectContext = createContext<ContainerObject>();
const AdapterContext = createContext<SnapSortAdapter>();

export interface ContainerProps extends Omit<
  JSX.HTMLAttributes<HTMLDivElement>,
  "style" | "ref"
> {
  style?: JSX.CSSProperties;
  config?: ContainerConfig;
  containerObject?: ContainerObject | null;
  itemId: string;
  locked?: boolean;
  selected?: boolean;
  metadata?: ItemMetadata;
  ref?: (container: ContainerObject) => void;
}

/** Owns a root adapter whose synchronous Solid updates precede Core layout reads. */
export function Container(props: ContainerProps): JSX.Element {
  const [local, attributes] = splitProps(props, [
    "children",
    "class",
    "style",
    "config",
    "containerObject",
    "itemId",
    "locked",
    "selected",
    "metadata",
    "ref",
  ]);
  const engine = useSnapEngine();
  const parent = useContext(ContainerObjectContext);
  const runtimeParent = useRuntimeParent();
  const inheritedAdapter = useContext(AdapterContext);
  const supplied = local.containerObject;
  const identity = local.itemId;
  if (!identity) throw new Error("SnapSort Container requires itemId.");
  const adapter: SnapSortAdapter = inheritedAdapter ?? {
    callbacks: {},
    commit(change) {
      batch(change);
      flushDetachedObjects();
    },
  };
  if (supplied && (!inheritedAdapter || supplied.adapter !== adapter))
    throw new Error(
      "An adopted Container must belong to the surrounding Solid root adapter.",
    );
  if (supplied && (supplied.engine !== engine || supplied.itemId !== identity))
    throw new Error("The supplied Container must match its Engine and itemId.");
  const originalCallbacks = supplied?.callbacks;
  const callbacks = () => ({
    ...originalCallbacks,
    ...local.config?.callbacks,
  });
  const container =
    supplied ??
    new ContainerObject(engine, parent ?? null, {
      ...local.config,
      itemId: identity,
      adapter,
      callbacks: callbacks(),
    });
  let host!: HTMLDivElement;
  createRenderEffect(() => {
    if (local.itemId !== identity || local.containerObject !== supplied)
      throw new Error("Changing Container identity requires remounting.");
    const config = local.config ?? {};
    if (local.metadata && "itemId" in local.metadata)
      throw new Error("Pass itemId as a prop, not metadata.");
    const mode = config.mode ?? container.mode;
    if (!parent && mode === "swap" && !callbacks().onItemSwap)
      throw new Error("Solid swap mode requires callbacks.onItemSwap.");
    container.locked = local.locked ?? true;
    container.selected = local.selected ?? false;
    container.metadata = local.metadata ?? {};
    container.mode = mode;
    container.config.name = config.name ?? container.config.name;
    container.config.animation = config.animation;
    container.config.insertionTargeting = config.insertionTargeting;
    container.callbacks = callbacks();
    container.direction = config.direction ?? "column";
    container.mainAxisAlign = config.mainAxisAlign ?? "start";
    container.wrap = config.wrap ?? "auto";
    container.stretchItems = config.stretchItems ?? false;
    container.dropPriority = config.dropPriority ?? 0;
  });
  local.ref?.(container);
  const element = (
    <AdapterContext.Provider value={adapter}>
      <RuntimeParentContext.Provider value={container}>
        <ContainerObjectContext.Provider value={container}>
          <div
            {...attributes}
            ref={host}
            class={`snapsort-container snapsort-mode-${local.config?.mode ?? container.mode} ${local.class ?? ""}`.trim()}
            style={{
              "align-items": "flex-start",
              display: "flex",
              "flex-direction": local.config?.direction ?? "column",
              "flex-wrap": "wrap",
              "justify-content":
                local.config?.mainAxisAlign === "center"
                  ? "center"
                  : "flex-start",
              position: "relative",
              ...local.style,
            }}
          >
            {local.children}
          </div>
        </ContainerObjectContext.Provider>
      </RuntimeParentContext.Provider>
    </AdapterContext.Provider>
  );
  createAttachment(
    container,
    runtimeParent,
    () => host,
    () => {
      container.element = host;
      container.hydrate();
      if (parent && !parent.itemOrderedList.includes(container))
        parent.attachItem(container);
      return () => container.detachElement();
    },
    !supplied,
  );
  return element;
}
