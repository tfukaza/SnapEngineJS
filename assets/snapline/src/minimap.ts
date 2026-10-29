import type { GraphController } from "./controlled-graph";
import { BaseObject } from "@snap-engine/core";
import type { Rect, Size } from "@snap-engine/core/geometry";
import { GroupState } from "./group";
import { NodeState } from "./node";
import type { GeometryWriter } from "./types";

export interface MinimapNodeGeometrySnapshot {
  readonly id: string;
  readonly group: boolean;
  readonly rect: Readonly<Rect>;
}

/** Copied geometry in minimap CSS pixels; viewport edges may lie outside the surface. */
export interface MinimapGeometrySnapshot {
  readonly size: Readonly<Size>;
  readonly nodes: readonly MinimapNodeGeometrySnapshot[];
  readonly viewport: Readonly<Rect> | null;
}

export interface MinimapConfig {
  padding: number;
}

/** Rejects invalid surface measurements before they enter projection arithmetic. */
function requireDimension(value: number): void {
  if (!Number.isFinite(value) || value < 0)
    throw new Error(
      "Minimap dimensions and padding must be finite and nonnegative.",
    );
}

/** Fits positive-area rectangles without consulting camera position. */
function contentBounds(
  nodes: readonly MinimapNodeGeometrySnapshot[],
): Rect | null {
  if (nodes.length === 0) return null;
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const { rect } of nodes) {
    left = Math.min(left, rect.x);
    top = Math.min(top, rect.y);
    right = Math.max(right, rect.x + rect.width);
    bottom = Math.max(bottom, rect.y + rect.height);
  }
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** Observes a live graph and projects its geometry through an independent, stable fit. */
export class MinimapController extends BaseObject {
  #padding: number;
  #size: Size = { width: 0, height: 0 };
  #nodes = new Map<NodeState, () => void>();
  #activeInteractions = new Set<NodeState>();
  #fit: Rect | null = null;
  #fitDirty = true;
  #writer: GeometryWriter<MinimapGeometrySnapshot> | null = null;
  #geometry: MinimapGeometrySnapshot = {
    size: { width: 0, height: 0 },
    nodes: [],
    viewport: null,
  };

  /** Creates an inert observer with explicit CSS-pixel padding. */
  constructor(
    readonly graph: GraphController,
    config: MinimapConfig,
  ) {
    super(graph.engine, graph);
    requireDimension(config.padding);
    this.#padding = config.padding;
    this.event.camera.viewChanged = this.#invalidate;
  }

  get padding(): number {
    return this.#padding;
  }
  set padding(value: number) {
    requireDimension(value);
    if (value === this.#padding) return;
    this.#padding = value;
    this.#invalidate();
  }

  get size(): Size {
    return { ...this.#size };
  }
  set size(value: Size) {
    requireDimension(value.width);
    requireDimension(value.height);
    if (value.width === this.#size.width && value.height === this.#size.height)
      return;
    this.#size = { ...value };
    this.#invalidate();
  }

  get geometrySnapshot(): MinimapGeometrySnapshot {
    return freezeMinimapGeometry(this.#geometry);
  }

  /** Primes and replaces the retained painter; stale disposers cannot detach a newer writer. */
  bindGeometryWriter(
    writer: GeometryWriter<MinimapGeometrySnapshot>,
  ): () => void {
    this.#writer = writer;
    try {
      writer(freezeMinimapGeometry(this.#geometry));
    } catch (error) {
      if (this.#writer === writer) this.#writer = null;
      throw error;
    }
    return () => {
      if (this.#writer === writer) this.#writer = null;
    };
  }

  /** Observes current states immediately, then completed membership changes. */
  protected override hydrateResources(): void {
    super.hydrateResources();
    this.ownHydrationCleanup(
      this.graph.query.subscribe(NodeState, () => this.#reconcileNodes()),
    );
    this.ownHydrationCleanup(() => {
      for (const release of this.#nodes.values()) release();
      this.#nodes.clear();
      this.#activeInteractions.clear();
      this.#fit = null;
      this.#fitDirty = true;
      this.#geometry = { size: { ...this.#size }, nodes: [], viewport: null };
    });
    this.#reconcileNodes();
  }

  /** Reconciles by runtime identity so duplicate domain IDs cannot merge observations. */
  #reconcileNodes(): void {
    const current = new Set(this.graph.query.all(NodeState));
    for (const [node, release] of this.#nodes) {
      if (current.has(node)) continue;
      release();
      this.#nodes.delete(node);
      this.#activeInteractions.delete(node);
    }
    for (const node of current) {
      if (this.#nodes.has(node)) continue;
      const stopGeometry = node.subscribeGeometryUpdateRequests(() => {
        this.#fitDirty = true;
        this.#invalidate();
      });
      const stopInteraction = node.subscribeGeometryInteraction(() =>
        this.#interactionChanged(node),
      );
      this.#nodes.set(node, () => {
        stopGeometry();
        stopInteraction();
      });
      this.#interactionChanged(node);
    }
    this.#fitDirty = true;
    this.#invalidate();
  }

  /** Keeps a world-space fit fixed until the last initiating gesture settles. */
  #interactionChanged(node: NodeState): void {
    if (node.geometryInteraction !== null && node.hydrated)
      this.#activeInteractions.add(node);
    else this.#activeInteractions.delete(node);
    this.#fitDirty = true;
    this.#invalidate();
  }

  /** Coalesces observations after graph measurements and camera/node writes. */
  #invalidate(): void {
    this.schedule(() => this.#paint(), {
      stage: "WRITE_3",
      taskId: `${this.id}-minimap`,
    });
  }

  /** Copies measured world bounds; authored sizes and retained collider caches are not snapshots. */
  #worldNodes(): MinimapNodeGeometrySnapshot[] {
    const nodes: MinimapNodeGeometrySnapshot[] = [];
    for (const node of this.#nodes.keys()) {
      if (!node.hydrated) continue;
      const { x, y, width, height } = node.hitBox.worldBoundsSnapshot;
      if (
        width <= 0 ||
        height <= 0 ||
        ![x, y, width, height].every(Number.isFinite)
      )
        continue;
      nodes.push({
        id: node.id,
        group: node instanceof GroupState,
        rect: { x, y, width, height },
      });
    }
    return nodes;
  }

  /** Projects copied geometry without layout reads and invokes the single retained painter. */
  #paint(): void {
    const nodes = this.#worldNodes();
    if (!this.#fit || (this.#fitDirty && this.#activeInteractions.size === 0)) {
      this.#fit = contentBounds(nodes);
      this.#fitDirty = false;
    }
    const fit = this.#fit;
    const width = this.#size.width - 2 * this.#padding;
    const height = this.#size.height - 2 * this.#padding;
    if (!fit || nodes.length === 0 || width <= 0 || height <= 0) {
      this.#geometry = { size: { ...this.#size }, nodes: [], viewport: null };
    } else {
      const scale = Math.min(width / fit.width, height / fit.height);
      const offsetX = this.#padding + (width - fit.width * scale) / 2;
      const offsetY = this.#padding + (height - fit.height * scale) / 2;
      const project = (rect: Readonly<Rect>): Rect => ({
        x: offsetX + (rect.x - fit.x) * scale,
        y: offsetY + (rect.y - fit.y) * scale,
        width: rect.width * scale,
        height: rect.height * scale,
      });
      const view = this.engine.camera?.viewSnapshot;
      this.#geometry = {
        size: { ...this.#size },
        nodes: nodes.map((node) => ({ ...node, rect: project(node.rect) })),
        viewport: view ? project(view.worldRect) : null,
      };
    }
    this.#geometry = freezeMinimapGeometry(this.#geometry);
    this.#writer?.(this.#geometry);
  }

  /** Drops the terminal painter closure after ordinary hydration cleanup. */
  protected override destroyResources(removeElement: boolean): void {
    this.#writer = null;
    super.destroyResources(removeElement);
  }
}

/** Protects projected engine-owned geometry without touching live node objects. */
function freezeMinimapGeometry(
  geometry: MinimapGeometrySnapshot,
): MinimapGeometrySnapshot {
  return Object.freeze({
    size: Object.freeze({ ...geometry.size }),
    nodes: Object.freeze(
      geometry.nodes.map((node) =>
        Object.freeze({ ...node, rect: Object.freeze({ ...node.rect }) }),
      ),
    ),
    viewport: geometry.viewport
      ? Object.freeze({ ...geometry.viewport })
      : null,
  });
}
