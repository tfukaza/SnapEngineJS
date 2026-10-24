import { addEdges, contentRect, outsetRect, type Size } from "../geometry";
import {
  createFlowBackendPlan,
  materializeFlowLayout,
  type FlowBackendPlan,
} from "./flow";
import {
  childRelativeOffset,
  flowAxesForDirection,
  inferFlowLayoutMetrics,
  LAYOUT_WRAP_TOLERANCE,
} from "./measurement";
import type {
  LayoutContainerPlan,
  LayoutEntry,
  LayoutNode,
  LayoutPlanOptions,
  LayoutPositions,
  LayoutResolutionPlan,
  VirtualInsertion,
} from "./model";
import {
  createSlotBackendPlan,
  materializeSlotLayout,
  type SlotBackendPlan,
} from "./slots";

type LayoutBackendPlan = FlowBackendPlan | SlotBackendPlan;

interface ContainerPlanGeometry<N> extends LayoutContainerPlan<N> {
  readonly entries: readonly LayoutEntry<N>[];
  readonly backend: LayoutBackendPlan;
}

interface InternalContainerPlan<N> extends ContainerPlanGeometry<N> {
  readonly baseDimensions: Size;
}

/** Returns a fresh child sequence with excluded nodes omitted, preserving order. */
export function layoutChildren<N extends LayoutNode<N>>(
  container: N,
  exclude?: (node: N) => boolean,
): N[] {
  return exclude
    ? container.children.filter((child) => !exclude(child))
    : container.children.slice();
}

/**
 * Builds the candidate's entry sequence without changing cached entries.
 * Insertions for this container apply in array order; each index is clamped
 * against the current sequence, including earlier insertions in this query.
 */
function materializeEntries<N extends LayoutNode<N>>(
  plan: ContainerPlanGeometry<N>,
  insertions: readonly VirtualInsertion<N>[],
): LayoutEntry<N>[] {
  const entries = plan.entries.slice();
  for (const insertion of insertions) {
    if (insertion.container !== plan.container) continue;
    const index = Math.max(0, Math.min(insertion.index, entries.length));
    entries.splice(index, 0, {
      kind: "virtual",
      insertion,
      width: insertion.entry.width,
      height: insertion.entry.height,
    });
  }
  return entries;
}

/** Dispatches a local projection to its prepared backend, returning fresh results. */
function materializeLayout<N extends LayoutNode<N>>(
  plan: ContainerPlanGeometry<N>,
  startX: number,
  startY: number,
  localInsertions: readonly VirtualInsertion<N>[],
): LayoutPositions<N> {
  const entries = materializeEntries(plan, localInsertions);
  return plan.backend.kind === "slots"
    ? materializeSlotLayout(plan.backend, startX, startY, entries)
    : materializeFlowLayout(plan, plan.backend, startX, startY, entries);
}

/**
 * Computes a container's projected border-box size from its entries and local
 * insertions. Width stays measured; row containers retain their measured minimum
 * height, while columns follow content height. Empty containers retain their box.
 */
function dimensionsFromLayout<N extends LayoutNode<N>>(
  plan: ContainerPlanGeometry<N>,
  localInsertions: readonly VirtualInsertion<N>[],
): Size {
  const positions = materializeLayout(plan, 0, 0, localInsertions);
  let maxRight = 0;
  let maxBottom = 0;
  for (const entry of plan.entries) {
    if (entry.kind !== "item") continue;
    const position =
      positions.itemPositions.get(entry.item) ??
      childRelativeOffset(plan.container.box, entry.item.box);
    maxRight = Math.max(maxRight, position.x + entry.width);
    maxBottom = Math.max(maxBottom, position.y + entry.height);
  }
  for (const rect of positions.virtualRects.values()) {
    maxRight = Math.max(maxRight, rect.x + rect.width);
    maxBottom = Math.max(maxBottom, rect.y + rect.height);
  }

  const box = plan.container.box;
  if (plan.entries.length === 0 && localInsertions.length === 0) {
    return { width: box.width, height: box.height };
  }
  const virtualSize = outsetRect(
    { x: 0, y: 0, width: maxRight, height: maxBottom },
    addEdges(box.border, box.padding),
  );
  return plan.axes.direction === "row"
    ? { width: box.width, height: Math.max(box.height, virtualSize.height) }
    : { width: box.width, height: virtualSize.height };
}

/**
 * Builds a reusable layout plan over a measured tree that the caller keeps
 * unchanged. Each eligible node is prepared once; excluded subtrees are skipped.
 * Plan-time insertions affect cached dimensions and ancestor growth, while
 * individual queries supply their own local insertions. The plan freezes its
 * cached data without freezing caller-owned nodes or insertion objects.
 */
export function createLayoutResolutionPlan<N extends LayoutNode<N>>(
  root: N,
  options: LayoutPlanOptions<N> = {},
): LayoutResolutionPlan<N> {
  const exclude = options.exclude;
  const wrapTolerance = options.wrapTolerance ?? LAYOUT_WRAP_TOLERANCE;
  const insertions = Object.freeze([...(options.insertions ?? [])]);
  const plans = new Map<N, InternalContainerPlan<N>>();

  /** Builds descendants first so each projected entry uses its resolved dimensions. */
  const buildContainerPlan = (container: N): InternalContainerPlan<N> => {
    const cached = plans.get(container);
    if (cached) return cached;
    options.diagnostics?.onNodeVisit?.(container);
    const eligibleChildren = Object.freeze(layoutChildren(container, exclude));
    const entries = Object.freeze(
      eligibleChildren.map((child): LayoutEntry<N> => {
        const childPlan = buildContainerPlan(child);
        const dimensions =
          child.children.length > 0 ? childPlan.baseDimensions : child.box;
        return Object.freeze({
          kind: "item",
          item: child,
          width: dimensions.width,
          height: dimensions.height,
        });
      }),
    );
    const axes = Object.freeze(flowAxesForDirection(container.direction));
    const content = contentRect(container.box);
    const contentSize = Object.freeze({
      width: content.width,
      height: content.height,
    });
    const metrics = Object.freeze(inferFlowLayoutMetrics(container, axes));
    const inputs = { container, axes, contentSize, metrics, eligibleChildren };
    const backend: LayoutBackendPlan =
      container.layoutModel === "slots" && container.children.length > 0
        ? createSlotBackendPlan(container)
        : createFlowBackendPlan(inputs, wrapTolerance);

    const geometry = {
      ...inputs,
      entries,
      backend,
    } satisfies ContainerPlanGeometry<N>;
    const localInsertions = insertions.filter(
      (insertion) => insertion.container === container,
    );
    const baseDimensions = Object.freeze(
      dimensionsFromLayout(geometry, localInsertions),
    );
    const plan = Object.freeze({ ...geometry, baseDimensions });
    plans.set(container, plan);
    return plan;
  };

  /** Retrieves an eligible node's cached plan, rejecting queries outside this tree. */
  const planFor = (container: N): InternalContainerPlan<N> => {
    const plan = plans.get(container);
    if (!plan) throw new Error("Node is outside this layout resolution");
    return plan;
  };

  buildContainerPlan(root);
  return Object.freeze({
    containerPlan(container: N): LayoutContainerPlan<N> {
      return planFor(container);
    },
    layoutPositions(
      container: N,
      startX: number,
      startY: number,
      localInsertions: readonly VirtualInsertion<N>[] = [],
    ): LayoutPositions<N> {
      return materializeLayout(
        planFor(container),
        startX,
        startY,
        localInsertions,
      );
    },
    virtualDimensions(container: N): Size {
      return planFor(container).baseDimensions;
    },
  });
}
