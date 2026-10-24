import type {
  Axis,
  BoxModel,
  Dimension,
  Edges,
  Point,
  Rect,
  Size,
} from "../geometry";

// Main-axis direction and alignment of a layout container.
export type LayoutDirection = "column" | "row";
export type LayoutMainAxisAlign = "start" | "center";

// Accumulated flow or measured grid slots, with optional flow wrapping.
export type LayoutModel = "flow" | "slots";
export type LayoutWrap = "auto" | "nowrap";

// A measured node and its layout settings. Callers keep this tree unchanged
// while a resolution plan is in use; the plan does not freeze caller-owned nodes.
export interface LayoutNode<Child extends LayoutNode<Child>> {
  readonly box: BoxModel;
  readonly children: readonly Child[];
  readonly direction: LayoutDirection;
  readonly mainAxisAlign: LayoutMainAxisAlign;
  readonly layoutModel: LayoutModel;
  readonly wrap: LayoutWrap;
  readonly stretchItems: boolean;
}

// Axis and dimension names for a flow direction.
export interface FlowAxes {
  readonly direction: LayoutDirection;
  readonly main: Axis;
  readonly cross: Axis;
  readonly mainSize: Dimension;
  readonly crossSize: Dimension;
}

// Content-relative metrics inferred from the original measured children.
export interface FlowMetrics {
  readonly mainStart: number;
  readonly crossStart: number;
  readonly mainGap: number;
  readonly crossGap: number;
  readonly lineCrossSize: number;
  readonly lineCount: number;
  // Largest measured main-axis extent, including trailing margin. This bounds
  // capacity from below when parsed box-model values differ from snapped layout.
  readonly measuredMainExtent: number;
}

// One measured visual line in content-box-relative coordinates.
export interface VisualLine<N> {
  readonly nodes: readonly N[];
  readonly crossStart: number;
  readonly crossSize: number;
}

// Border-box dimensions and margins of an entry outside the measured tree.
export interface VirtualEntry extends Size {
  readonly margin: Edges;
}

// An entry inserted before index in the current eligible sequence. Insertions
// apply in array order, with each index clamped to the sequence's current bounds.
export interface VirtualInsertion<N> {
  readonly container: N;
  readonly index: number;
  readonly entry: VirtualEntry;
}

// Each query returns fresh, caller-owned maps, points, and rectangles.
export interface LayoutPositions<N> {
  readonly itemPositions: Map<N, Point>;
  readonly virtualRects: Map<VirtualInsertion<N>, Rect>;
}

// Deterministic work-count hooks for tests.
export interface LayoutPlanDiagnostics<N> {
  onNodeVisit?: (node: N) => void;
}

export interface LayoutPlanOptions<N> {
  // Excluded children and their subtrees do not participate in the plan.
  readonly exclude?: (node: N) => boolean;
  // Entries included in cached dimensions so descendant growth reaches ancestors.
  readonly insertions?: readonly VirtualInsertion<N>[];
  // Defaults to LAYOUT_WRAP_TOLERANCE in CSS pixels. Divide by camera zoom for
  // world-space measurements so the tolerance stays constant on screen.
  readonly wrapTolerance?: number;
  readonly diagnostics?: LayoutPlanDiagnostics<N>;
}

// Frozen, cached layout inputs for one container in a resolution plan.
export interface LayoutContainerPlan<N> {
  readonly container: N;
  readonly axes: FlowAxes;
  readonly contentSize: Size;
  readonly metrics: FlowMetrics;
  readonly eligibleChildren: readonly N[];
}

// Reusable queries over a stable measured tree. Cached plan data is frozen;
// referenced caller-owned nodes and virtual entries must remain unchanged.
export interface LayoutResolutionPlan<N> {
  /** Returns cached inputs for an eligible node, throwing for nodes outside the plan. */
  containerPlan(container: N): LayoutContainerPlan<N>;
  /**
   * Projects entries from a content-box origin in the tree's coordinate space.
   * Local insertions replace this container's plan-time insertions for this query;
   * cached descendant dimensions still include their plan-time insertions.
   * Returns fresh result maps without changing the measured tree or cached plan.
   */
  layoutPositions(
    container: N,
    startX: number,
    startY: number,
    localInsertions?: readonly VirtualInsertion<N>[],
  ): LayoutPositions<N>;
  /** Returns the cached border-box size with plan-time insertions included. */
  virtualDimensions(container: N): Size;
}

// Shared placement entries; their dimensions already include descendant growth.
export type LayoutEntry<N> =
  | {
      readonly kind: "item";
      readonly item: N;
      readonly width: number;
      readonly height: number;
    }
  | {
      readonly kind: "virtual";
      readonly insertion: VirtualInsertion<N>;
      readonly width: number;
      readonly height: number;
    };
