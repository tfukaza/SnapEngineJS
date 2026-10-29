import type { GraphController } from "./controlled-graph";
import {
  mergeDefined,
  type BaseObject,
  type Engine,
  type PointerPosition,
} from "@snap-engine/core";
import {
  pointIntersectsRect,
  rectArea,
  rectContainsRect,
} from "@snap-engine/core/geometry";
import { NodeState, type NodeConfig } from "./node";
import { getGraphRegistry } from "./internal/shared-data";

export interface GroupConfig extends NodeConfig {
  /** Additional eligibility filter applied after geometric containment. */
  canContain?: (event: GroupContainEvent) => boolean;
  groupCallbacks?: GroupCallbacks;
}

export interface GroupContainEvent {
  group: GroupState;
  node: NodeState;
  centerContained: boolean;
  boundsContained: boolean;
}

export interface GroupMembershipEvent {
  group: GroupState;
  added: readonly NodeState[];
  removed: readonly NodeState[];
  /** Direct members only. Use `group.descendants` for the complete subtree. */
  members: readonly NodeState[];
}

export interface GroupCallbacks {
  onMembershipChange?: (event: GroupMembershipEvent) => void;
}

export interface GroupMembershipResolutionEvent {
  node: NodeState;
  /** Safe eligible candidates, ordered from innermost to outermost. */
  candidates: readonly GroupState[];
  defaultParent: GroupState | null;
}

export type GroupMembershipResolver = (
  event: GroupMembershipResolutionEvent,
) => GroupState | null;

const DEFAULT_GROUP_CONFIG = {
  minWidth: 160,
  minHeight: 120,
} satisfies Partial<GroupConfig>;

/** Orders eligible parents from smallest world-space area to largest, then by stable engine identity. */
function stableGroupOrder(left: GroupState, right: GroupState): number {
  const areaDelta =
    rectArea(left.hitBox.worldBoundsSnapshot) -
    rectArea(right.hitBox.worldBoundsSnapshot);
  return areaDelta || String(left.id).localeCompare(String(right.id));
}

/** Applies the membership resolver to ordered eligible groups, rejecting an out-of-set result. */
function resolveParent(
  node: NodeState,
  candidates: GroupState[],
  resolver: GroupMembershipResolver | null,
): GroupState | null {
  candidates.sort(stableGroupOrder);
  const defaultParent = candidates[0] ?? null;
  if (!resolver) return defaultParent;

  const resolved = resolver({ node, candidates, defaultParent });
  if (resolved === null || candidates.includes(resolved)) return resolved;

  console.warn(
    "SnapLine group membership resolver returned a group outside its eligible candidates; using the default parent.",
    { node, resolved, candidates },
  );
  return defaultParent;
}

/** Checks whether a proposed group parent would close a cycle in the partial membership forest. */
function wouldCreateGroupCycle(
  node: GroupState,
  parent: GroupState,
  nextParents: Map<NodeState, GroupState>,
): boolean {
  let ancestor: GroupState | undefined = parent;
  const visited = new Set<GroupState>();
  while (ancestor && !visited.has(ancestor)) {
    if (ancestor === node) return true;
    visited.add(ancestor);
    ancestor = nextParents.get(ancestor);
  }
  return false;
}

/** Return the node's settled, exclusive direct parent group. */
export function getParentGroup(node: NodeState): GroupState | null {
  return getGraphRegistry(node).parentGroups.get(node) ?? null;
}

/**
 * Override automatic innermost-group selection within one explicit graph.
 * The resolver may return one of `event.candidates` or `null`.
 */
export function setGroupMembershipResolver(
  graph: GraphController,
  resolver: GroupMembershipResolver,
): () => void {
  const registry = getGraphRegistry(graph);
  registry.membershipResolver = resolver;
  const refresh = () => {
    // Any live group re-derives this graph's membership forest.
    registry.groups[0]?.refreshMembership(true);
  };
  refresh();

  return () => {
    if (registry.membershipResolver !== resolver) return;
    registry.membershipResolver = null;
    refresh();
  };
}

// A box with settled geometric membership. Membership is exclusive: each node
// has one direct parent, while nested groups form a recursive tree.
class GroupState extends NodeState {
  #members: Set<NodeState> = new Set();
  #carry: NodeState[] = [];
  #carryOrigins = new Map<NodeState, { x: number; y: number }>();
  #carryGroupOrigin = { x: 0, y: 0 };
  #groupCallbacks: GroupCallbacks;
  #groupConfig: GroupConfig;

  /** Rebuilds exclusive group membership and publishes deltas only after every parent relation is installed. */
  static #reconcileMembership(source: GroupState, fireDelta: boolean): void {
    const registry = getGraphRegistry(source);
    if (registry.reconcilingMembership) return;
    registry.reconcilingMembership = true;

    try {
      const groups = [...registry.groups];
      const nextMembers = new Map<GroupState, Set<NodeState>>(
        groups.map((group) => [group, new Set()]),
      );
      const nextParents = new Map<NodeState, GroupState>();

      const nodes = registry.nodes;
      const groupNodes = [...groups].sort(stableGroupOrder);
      const ordinaryNodes = nodes.filter(
        (node) => !(node instanceof GroupState),
      );

      // Resolve groups first so the partial parent map can reject cycle-closing edges.
      for (const node of groupNodes) {
        const candidates = groups.filter(
          (group) =>
            group !== node &&
            group.allowsMembership(node) &&
            !wouldCreateGroupCycle(node, group, nextParents),
        );
        const parent = resolveParent(
          node,
          candidates,
          registry.membershipResolver,
        );
        if (!parent) continue;
        nextMembers.get(parent)?.add(node);
        nextParents.set(node, parent);
      }

      // Ordinary nodes cannot form membership cycles. They choose the
      // innermost eligible group after the group hierarchy is settled.
      for (const node of ordinaryNodes) {
        const candidates = groups.filter((group) =>
          group.allowsMembership(node),
        );
        const parent = resolveParent(
          node,
          candidates,
          registry.membershipResolver,
        );
        if (!parent) continue;
        nextMembers.get(parent)?.add(node);
        nextParents.set(node, parent);
      }

      const deltas = groups.map((group) => {
        const previous = group.#members;
        const next = nextMembers.get(group) ?? new Set<NodeState>();
        return {
          group,
          next,
          added: [...next].filter((node) => !previous.has(node)),
          removed: [...previous].filter((node) => !next.has(node)),
        };
      });

      for (const node of nodes) {
        const parent = nextParents.get(node);
        if (parent) registry.parentGroups.set(node, parent);
        else registry.parentGroups.delete(node);
      }
      for (const { group, next } of deltas) group.#members = next;

      if (fireDelta) {
        for (const { group, next, added, removed } of deltas) {
          if (!added.length && !removed.length) continue;
          group.#groupCallbacks.onMembershipChange?.({
            group,
            added,
            removed,
            members: [...next],
          });
        }
      }
    } finally {
      registry.reconcilingMembership = false;
    }
  }

  /** Registers a group with resolved geometry limits and its own membership callbacks. */
  constructor(engine: Engine, parent: BaseObject | null, config: GroupConfig) {
    const merged = mergeDefined<GroupConfig>(
      {
        ...DEFAULT_GROUP_CONFIG,
        id: config.id,
        initialGeometry: config.initialGeometry,
      },
      config,
    );
    super(engine, parent, merged);
    this.#groupConfig = merged;
    this.#groupCallbacks = merged.groupCallbacks ?? {};
  }

  /** Registers group membership only while the group is active. */
  protected override hydrateResources(): void {
    super.hydrateResources();
    const registry = getGraphRegistry(this);
    registry.groups.push(this);
    this.ownHydrationCleanup(() => {
      const index = registry.groups.indexOf(this);
      if (index >= 0) registry.groups.splice(index, 1);
    });
  }

  get groupCallbacks(): GroupCallbacks {
    return this.#groupCallbacks;
  }

  /** Direct settled members. */
  get members(): ReadonlySet<NodeState> {
    return this.#members;
  }

  /** Every settled member below this group, recursively and without duplicates. */
  get descendants(): ReadonlySet<NodeState> {
    const result = new Set<NodeState>();
    const visit = (group: GroupState): void => {
      for (const member of group.#members) {
        if (result.has(member)) continue;
        result.add(member);
        if (member instanceof GroupState) visit(member);
      }
    };
    visit(this);
    return result;
  }

  get parentGroup(): GroupState | null {
    return getParentGroup(this);
  }

  /** Applies center containment for nodes, full containment for groups, then application policy. */
  allowsMembership(node: NodeState): boolean {
    const box = this.hitBox.worldBoundsSnapshot;
    const nodeBounds = node.hitBox.worldBoundsSnapshot;
    const centerContained = pointIntersectsRect(nodeBounds.center, box);
    const boundsContained = rectContainsRect(box, nodeBounds);

    // Ordinary nodes use center containment. A nested group must fit completely
    // so partially overlapping peers cannot become a parent/child pair.
    if (node instanceof GroupState ? !boundsContained : !centerContained) {
      return false;
    }

    return (
      this.#groupConfig.canContain?.({
        group: this,
        node,
        centerContained,
        boundsContained,
      }) ?? true
    );
  }

  /** Reconciles this graph's group forest and optionally reports membership deltas. */
  refreshMembership(fireDelta: boolean): void {
    GroupState.#reconcileMembership(this, fireDelta);
  }

  /** Updates group dimensions and immediately re-evaluates geometric membership. */
  setSizeState(width: number, height: number): void {
    super.setSizeState(width, height);
    this.refreshMembership(true);
  }

  /** Captures descendant world origins and attaches their transforms for a single carried drag. */
  protected override beginSelectionDrag(position: PointerPosition): void {
    super.beginSelectionDrag(position);
    this.#carryGroupOrigin = {
      x: this.worldTransform.x,
      y: this.worldTransform.y,
    };
    this.#carry = [...this.descendants];
    this.#carryOrigins.clear();
    for (const member of this.#carry) {
      this.#carryOrigins.set(member, {
        x: member.worldTransform.x,
        y: member.worldTransform.y,
      });
      member.attachTransformToGroup(this);
    }
  }

  /** Reports whether another selected node is already carried by this group. */
  protected override containsSelectionDragNode(node: NodeState): boolean {
    return this.descendants.has(node);
  }

  /** Returns the group and every carried participant once for a geometry commit. */
  protected override selectionDragNodes(): NodeState[] {
    return [...new Set([this, ...this.#carry])];
  }

  /** Releases temporary parenting and preserves each carried node’s final world displacement. */
  protected override finishSelectionDrag(): void {
    const dx = this.worldTransform.x - this.#carryGroupOrigin.x;
    const dy = this.worldTransform.y - this.#carryGroupOrigin.y;
    for (const member of this.#carry) {
      member.detachTransformFromGroup();
      const origin = this.#carryOrigins.get(member);
      if (origin) {
        member.worldTransform = {
          x: origin.x + dx,
          y: origin.y + dy,
        };
      }
      member.scheduleTransformAndLines();
    }
    this.#carry = [];
    this.#carryOrigins.clear();
  }

  /** Returns temporarily carried nodes to their own lifetimes before group deactivation. */
  protected override dehydrateResources(): void {
    this.finishSelectionDrag();
    super.dehydrateResources();
  }

  /** Releases carried transforms and group membership before ordinary node teardown. */
  protected override destroyResources(removeElement: boolean): void {
    const registry = getGraphRegistry(this);
    const index = registry.groups.indexOf(this);
    if (index >= 0) registry.groups.splice(index, 1);
    for (const member of this.#carry) member.detachTransformFromGroup();
    this.#carry = [];
    this.#carryOrigins.clear();
    registry.parentGroups.delete(this);

    registry.groups[0]?.refreshMembership(true);
    super.destroyResources(removeElement);
  }
}

export { GroupState };
