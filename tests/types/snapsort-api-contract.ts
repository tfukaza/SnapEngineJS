import type { Circle, Rect } from "@snap-engine/core/geometry";
import type { ItemHitbox } from "@snap-engine/snapsort";
import {
  Container,
  DROP_REJECT_PRIORITY,
  Item,
  KeyboardDragController,
  createSortEntries,
  createSortEntry,
  createSortTree,
  createVanillaAdapter,
  defaultAnimations,
  insertionMarkerRect,
  applySortChange,
  stockInsertionMarkerRectOptions,
  toContainerLocalRect,
  type ContainerAnimations,
  type ContainerCallbacks,
  type ContainerConfig,
  type ContainerOptions,
  type CreateVanillaAdapterOptions,
  type DragLocation,
  type DragSession,
  type DropPriorityEvent,
  type GhostInsertEvent,
  type GhostChangeEvent,
  type GhostMoveEvent,
  type GhostRemoveEvent,
  type GhostState,
  type InsertionGapSegment,
  type InsertionAnchor,
  type InsertionTargetingOptions,
  type InsertionMarkerNeighbor,
  type InsertionMarkerRectOptions,
  type InsertionMarkerState,
  type ItemInsertEvent,
  type ItemMoveEvent,
  type ItemOptions,
  type ItemRemoveEvent,
  type ItemSwapEvent,
  type KeyboardDragBindings,
  type KeyboardDragControllerOptions,
  type SortEntry,
  type SortTree,
  type SortChange,
  type SnapSortAdapter,
  type SortMode,
} from "@snap-engine/snapsort";
import {
  prioritizeIntersectingContainer,
  prioritizeNearestContainerEdge,
  prioritizePointerContainer,
  prioritizeTreeDepth,
  rejectDrop,
} from "@snap-engine/snapsort/callbacks";
import type { GhostProps } from "@snap-engine/snapsort/react";
import * as reactBinding from "@snap-engine/snapsort/react";

declare const container: Container;
declare const item: Item;
declare const callbacks: ContainerCallbacks;
declare const config: ContainerConfig;
declare const animations: ContainerAnimations;
declare const insertEvent: ItemInsertEvent;
declare const moveEvent: ItemMoveEvent;
declare const removeEvent: ItemRemoveEvent;
declare const swapEvent: ItemSwapEvent;
declare const session: DragSession;
declare const ghost: GhostState;
declare const insertionMarker: InsertionMarkerState;
declare const insertionNeighbor: InsertionMarkerNeighbor;
declare const ghostInsertEvent: GhostInsertEvent;
declare const ghostMoveEvent: GhostMoveEvent;
declare const ghostRemoveEvent: GhostRemoveEvent;
declare const ghostProps: GhostProps;
declare const adapter: SnapSortAdapter;
declare const engine: import("@snap-engine/core").Engine;

void prioritizePointerContainer;
void prioritizeIntersectingContainer;
void prioritizeNearestContainerEdge;
void prioritizeTreeDepth;
void rejectDrop;
void DROP_REJECT_PRIORITY;

const dropPolicy = (event: DropPriorityEvent): number | undefined => {
  const candidateIndex: number = event.index;
  void candidateIndex;
  return event.containerMetadata.disabled ? DROP_REJECT_PRIORITY : undefined;
};
const policyCallbacks: ContainerCallbacks = { getDropPriority: dropPolicy };
void policyCallbacks;

const itemOptions: ItemOptions = { itemId: "task-1" };
const constructedItem = new Item(engine, null, itemOptions);
const constructedContainer = new Container(engine, null, {
  itemId: "tasks-root",
});
const keyboardBindings: KeyboardDragBindings = {
  liftDrop: ["Enter", " "],
  previous: { row: ["ArrowLeft"] },
};
const keyboardOptions: KeyboardDragControllerOptions = {
  bindings: keyboardBindings,
};
const keyboardController = new KeyboardDragController(
  constructedContainer,
  keyboardOptions,
);
keyboardController.destroy();
const reactItemProps: reactBinding.ItemProps = {
  children: null,
  itemId: "task-2",
};
const reactContainerProps: reactBinding.ContainerProps = {
  itemId: "react-root",
};

container.attachItem(item);
const publicConfig: ContainerConfig = container.config;
const insertionAnchor: InsertionAnchor = "bottom-right";
const insertionTargeting: InsertionTargetingOptions = {
  reference: "pointer",
  anchor: insertionAnchor,
};
publicConfig.insertionTargeting = insertionTargeting;
// @ts-expect-error Only pointer and item references are supported.
insertionTargeting.reference = "viewport";
// @ts-expect-error Anchor names use the nine physical box positions.
insertionTargeting.anchor = "start";
const mode: SortMode = publicConfig.mode ?? "euclidean";
const moveAnimation = animations.move ?? defaultAnimations.move;
const containerOptions: ContainerOptions = {
  itemId: "adapter-root",
  adapter,
};
const observedAdapter: SnapSortAdapter = container.adapter;
container.callbacks = callbacks;
const leafEntries = createSortEntries([{ id: "item-a" }], (value) => value.id);
const childTree = createSortTree(leafEntries);
const parentEntry = createSortEntry({ id: "group" }, "group", childTree);
let sortTree: SortTree<{ id: string }> = createSortTree([parentEntry]);
const entries: readonly SortEntry<{ id: string }>[] = sortTree.entries;
const observedRenderItemId: string = entries[0].itemId;
const ghostChangeEvent: GhostChangeEvent = ghostMoveEvent;
const sortChange: SortChange = ghostChangeEvent;
const ghostChanges: readonly SortChange[] = [
  ghostInsertEvent,
  ghostMoveEvent,
  ghostRemoveEvent,
];
const unifiedGhostCallbacks: ContainerCallbacks = {
  onGhostChange(event) {
    const operation: "insert" | "move" | "remove" = event.operation;
    if (event.operation === "insert") {
      const insertion: GhostInsertEvent = event;
      const anchor: HTMLElement | null = event.beforeElement;
      // @ts-expect-error An insertion has no previous location.
      event.from;
      void [insertion, anchor, event.to];
    } else if (event.operation === "move") {
      const movement: GhostMoveEvent = event;
      void [movement, event.from, event.to, event.beforeElement];
    } else {
      const removal: GhostRemoveEvent = event;
      // @ts-expect-error A removal has no destination.
      event.to;
      // @ts-expect-error A removal has no insertion anchor.
      event.beforeElement;
      void [removal, event.from];
    }
    // @ts-expect-error Ghost operation identity is read-only.
    event.operation = "move";
    // @ts-expect-error Ghost state identity is read-only.
    event.ghost = ghost;
    void operation;
  },
};
unifiedGhostCallbacks.onGhostChange?.(ghostInsertEvent);
unifiedGhostCallbacks.onGhostChange?.(ghostMoveEvent);
unifiedGhostCallbacks.onGhostChange?.(ghostRemoveEvent);
void ghostChanges;
sortTree = applySortChange(sortTree, ghostInsertEvent);
sortTree = applySortChange(sortTree, ghostMoveEvent);
sortTree = applySortChange(sortTree, ghostRemoveEvent);
sortTree = applySortChange(sortTree, moveEvent);
sortTree = applySortChange(sortTree, swapEvent);
sortTree = applySortChange(sortTree, removeEvent);
const observedGhost: GhostState = ghostProps.ghost;
const horizontalGap: InsertionGapSegment = {
  orientation: "horizontal",
  x: 12,
  y: 24,
  length: 180,
};
const markerOptions: InsertionMarkerRectOptions = {
  thickness: 2,
  startInset: 12,
  endInset: 8,
};
const markerRect: Rect = insertionMarkerRect(insertionMarker, markerOptions);
const stockMarkerOptions: InsertionMarkerRectOptions =
  stockInsertionMarkerRectOptions;
const vanillaOptions: CreateVanillaAdapterOptions = {
  insertionMarker: markerOptions,
  createGhostElement(event) {
    const operation: "create" = event.operation;
    void [operation, event.ghost];
    return document.createElement("div");
  },
};
const vanillaAdapter: SnapSortAdapter = createVanillaAdapter(vanillaOptions);
const worldRect: Rect = { x: 10, y: 20, width: 30, height: 40 };
const localRect: Rect = toContainerLocalRect(worldRect, container);
const containerNeighbor: InsertionMarkerNeighbor = {
  item: container,
  itemId: "nested-container",
  itemMetadata: {},
  rect: { x: 0, y: 0, width: 120, height: 80 },
};
const observedGap: InsertionGapSegment = insertionMarker.gap;
const observedPrevious: InsertionMarkerNeighbor | null =
  insertionMarker.previous;
const observedNext: InsertionMarkerNeighbor | null = insertionMarker.next;
const observedCurrentPlacement: boolean = insertionMarker.isCurrentPlacement;
const markerGhostProps: GhostProps = {
  ghost: insertionMarker,
  insertionMarker: markerOptions,
};
void [
  mode,
  moveAnimation,
  reactBinding.Container,
  constructedItem,
  constructedContainer,
  keyboardController,
  keyboardBindings,
  keyboardOptions,
  reactItemProps,
  reactContainerProps,
  containerOptions,
  observedAdapter,
  entries,
  observedRenderItemId,
  sortTree,
  sortChange,
  observedGhost,
  ghost,
  horizontalGap,
  markerRect,
  stockMarkerOptions,
  vanillaAdapter,
  localRect,
  containerNeighbor,
  observedGap,
  observedPrevious,
  observedNext,
  observedCurrentPlacement,
  markerGhostProps,
];

// @ts-expect-error Item identity is required at construction.
new Item(engine, null);
// @ts-expect-error Container identity is required at construction.
new Container(engine, null);
// @ts-expect-error React Item identity is required.
const _missingReactItemId: reactBinding.ItemProps = { children: null };
// @ts-expect-error React Container identity is required.
const _missingReactContainerId: reactBinding.ContainerProps = {};
// @ts-expect-error application identity is immutable.
item.itemId = "replacement";

const directSession: DragSession | null = item.beginDirectDrag();

void directSession;

const observedRoot: Container = session.root;
const _observedItems: readonly Item[] = session.items;
const observedStatus = session.status;
session.dragVisual = "preview";
session.dropEffect = "none";

if (session.input.inputType === "pointer") {
  const pointerId: number = session.input.pointerId;
  const startX: number = session.input.start.x;
  const pointerY: number = session.input.pointer.y;

  // @ts-expect-error Direct navigation is unavailable for pointer input.
  session.input.moveNext();

  void [pointerId, startX, pointerY];
} else {
  const candidates: readonly DragLocation[] = session.input.candidates;
  const currentTarget: DragLocation | null = session.input.currentTarget;

  const movedNext: boolean = session.input.moveNext();
  const movedPrevious: boolean = session.input.movePrevious();
  const movedTo: boolean = session.input.moveTo(container, 0);
  const dropped: boolean = session.input.drop();
  const cancelled: boolean = session.input.cancel();

  // @ts-expect-error Direct input has no physical pointer id.
  session.input.pointerId;

  void [
    candidates,
    currentTarget,
    movedNext,
    movedPrevious,
    movedTo,
    dropped,
    cancelled,
  ];
}

void [observedRoot, observedStatus];

// @ts-expect-error the active session handle is installed by SnapSort.
container.dragSession = session;
// @ts-expect-error participant arrays are read-only.
session.items.push(item);
// @ts-expect-error source arrays are read-only.
session.sources.pop();
// @ts-expect-error source locations are read-only.
session.sources[0].index = 2;
// @ts-expect-error session coordinates are read-only.
session.input.pointer.x = 10;
// @ts-expect-error session coordinates are read-only.
session.input.start.y = 10;
// @ts-expect-error status is lifecycle-owned.
session.status = "active";
// @ts-expect-error participants are lifecycle-owned.
session.pressedItem = item;
// @ts-expect-error renderer adapters are construction-only ContainerOptions.
config.adapter;
// @ts-expect-error insertion geometry conversion always requires explicit presentation options.
insertionMarkerRect(insertionMarker);
// @ts-expect-error all three marker presentation options are required.
const _incompleteMarkerOptions: InsertionMarkerRectOptions = {
  thickness: 3,
  startInset: 0,
};
// @ts-expect-error insertion gap geometry is immutable.
horizontalGap.length = 200;
// @ts-expect-error adjacent geometry is a frozen snapshot.
insertionNeighbor.rect.x = 0;
// @ts-expect-error the stock renderer contract is immutable.
stockInsertionMarkerRectOptions.thickness = 4;
// @ts-expect-error a true insertion cannot materialize an application value.
sortTree = applySortChange(sortTree, insertEvent);

const circleHitbox: ItemHitbox = {
  shape: "circle",
  circle: { x: 0, y: 0, radius: 4 } satisfies Circle,
};
void circleHitbox;
