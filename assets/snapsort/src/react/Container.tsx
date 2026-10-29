"use client";
import { mountObject } from "@snap-engine/core/internal";
import { flushDetachedObjects } from "@snap-engine/core/internal";
import {
  RuntimeParentContext,
  useRuntimeParent,
  useObject,
  useClientLayoutEffect,
} from "@snap-engine/core/internal/react";
import {
  createContext,
  forwardRef,
  useCallback,
  useContext,
  useImperativeHandle,
  useRef,
  type HTMLAttributes,
  type ReactNode,
} from "react";
import {
  Container as ContainerObject,
  type ContainerCallbacks,
  type ContainerConfig,
  type ItemMetadata,
  type SnapSortAdapter,
} from "@snap-engine/snapsort";
import { flushSync } from "react-dom";
import { useSnapEngine } from "@snap-engine/core/react";
import { useFlushSnapSortAttachments } from "./useFlushSnapSortAttachments";

export const ContainerObjectContext = createContext<ContainerObject | null>(
  null,
);
const AdapterContext = createContext<SnapSortAdapter | null>(null);

export interface ContainerProps extends Omit<
  HTMLAttributes<HTMLDivElement>,
  "children"
> {
  children?: ReactNode;
  className?: string;
  config?: ContainerConfig;
  containerObject?: ContainerObject | null;
  itemId: string;
  locked?: boolean;
  /** Consumer-owned selection flag — see `Item.selected` in `@snap-engine/snapsort`. Only meaningful when `locked` is `false`. */
  selected?: boolean;
  metadata?: ItemMetadata;
}

/** Owns a runtime container and commits framework state before core reads layout. */
export const Container = forwardRef<ContainerObject, ContainerProps>(
  function SnapSortContainer(
    {
      children,
      className = "",
      config = {},
      containerObject = null,
      itemId,
      locked = true,
      selected = false,
      metadata = {},
      style,
      ...divProps
    },
    ref,
  ) {
    const engine = useSnapEngine();
    const parentContainer = useContext(ContainerObjectContext);
    const runtimeParent = useRuntimeParent();
    const parentAdapter = useContext(AdapterContext);
    const containerDomRef = useRef<HTMLDivElement>(null);
    const initial = useRef({
      containerObject,
      itemId,
      ownsContainer: containerObject == null,
      callbacks: containerObject?.callbacks,
    }).current;
    if (containerObject !== initial.containerObject) {
      throw new Error(
        "SnapSort Container: the `containerObject` prop cannot change after mount.",
      );
    }
    if (!initial.itemId) {
      throw new Error("SnapSort Container: missing required `itemId` prop.");
    }
    if (itemId !== initial.itemId) {
      throw new Error(
        "SnapSort Container: the `itemId` prop cannot change after mount. Remount the Container with a new key.",
      );
    }
    if (containerObject && containerObject.itemId !== initial.itemId) {
      throw new Error(
        "SnapSort Container: the supplied `containerObject` ID must exactly match the `itemId` prop.",
      );
    }
    const flushSnapSortAttachments = useFlushSnapSortAttachments();
    const commitFrameworkMutation = useCallback(
      (mutation: () => void) => {
        flushSync(mutation);
        flushDetachedObjects();
        // Newly mounted attachment effects must finish in this pre-paint commit
        // before core reads layout.
        flushSnapSortAttachments();
      },
      [flushSnapSortAttachments],
    );
    const commitRef = useRef(commitFrameworkMutation);
    commitRef.current = commitFrameworkMutation;
    const adapterRef = useRef<SnapSortAdapter | null>(null);
    if (!adapterRef.current) {
      adapterRef.current = parentAdapter ?? {
        callbacks: {},
        commit: (mutation) => commitRef.current(mutation),
      };
    }
    const adapter = adapterRef.current;
    if (!parentAdapter && containerObject) {
      throw new Error(
        "SnapSort Container: adopting a root `containerObject` is unsupported because React must own the root adapter. Let the component create the root Container instead.",
      );
    }
    if (parentAdapter && adapter !== parentAdapter) {
      throw new Error(
        "SnapSort Container: every nested Container must use this React root's adapter.",
      );
    }
    if (containerObject && containerObject.adapter !== adapter) {
      throw new Error(
        "SnapSort Container: an adopted Container must already use this React root's adapter.",
      );
    }
    const callbacks: ContainerCallbacks = {
      ...initial.callbacks,
      ...config.callbacks,
    };
    const resolvedMode = config.mode ?? containerObject?.mode ?? "euclidean";
    if (!parentContainer && resolvedMode === "swap" && !callbacks.onItemSwap) {
      throw new Error(
        "SnapSort Container: swap mode in the React adapter requires callbacks.onItemSwap so React state can commit the pairwise exchange atomically.",
      );
    }
    if ("itemId" in metadata) {
      throw new Error(
        "SnapSort Container: `metadata.itemId` was removed. Pass `itemId` as its own prop instead.",
      );
    }

    const container = useObject(
      () =>
        containerObject ??
        new ContainerObject(engine, parentContainer ?? null, {
          ...config,
          itemId: initial.itemId,
          adapter,
          callbacks,
        }),
    );
    const direction = config.direction ?? "column";
    const mainAxisAlign = config.mainAxisAlign ?? "start";
    useClientLayoutEffect(() => {
      if (!container) return;
      container.locked = locked;
      container.selected = selected;
      container.metadata = metadata;
      container.mode = config.mode ?? container.mode;
      container.config.name = config.name ?? container.config.name;
      container.config.animation = config.animation;
      container.config.insertionTargeting = config.insertionTargeting;
      container.callbacks = callbacks;
      container.direction = direction;
      container.mainAxisAlign = mainAxisAlign;
      container.wrap = config.wrap ?? "auto";
      container.stretchItems = config.stretchItems ?? false;
      container.dropPriority = config.dropPriority ?? 0;
    });
    useClientLayoutEffect(
      () =>
        mountObject(
          container,
          runtimeParent,
          () => {
            if (container.engine !== engine)
              throw new Error(
                "The supplied Container belongs to another Engine.",
              );
            container.element = containerDomRef.current!;
            container.hydrate();
            if (
              parentContainer &&
              !parentContainer.itemOrderedList.includes(container)
            )
              parentContainer.attachItem(container);
            return () => {
              container.detachElement();
            };
          },
          initial.ownsContainer,
          containerDomRef.current,
        ),
      [container, runtimeParent],
    );
    useImperativeHandle(ref, () => container!, [container]);

    return (
      <AdapterContext.Provider value={adapter}>
        <RuntimeParentContext.Provider value={container}>
          <ContainerObjectContext.Provider value={container}>
            <div
              {...divProps}
              ref={containerDomRef}
              className={`snapsort-container snapsort-mode-${resolvedMode} ${className}`.trim()}
              style={{
                alignItems: "flex-start",
                display: "flex",
                flexDirection: direction,
                flexWrap: "wrap",
                justifyContent:
                  mainAxisAlign === "center" ? "center" : "flex-start",
                position: "relative",
                ...style,
              }}
            >
              {children}
            </div>
          </ContainerObjectContext.Provider>
        </RuntimeParentContext.Provider>
      </AdapterContext.Provider>
    );
  },
);
