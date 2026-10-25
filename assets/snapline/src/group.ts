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
import { NodeMirror, type NodeConfig } from "./node";
import { getGraphRegistry } from "./internal/shared-data";

export interface GroupConfig extends NodeConfig {
  width?: number;
  height?: number;
  /** Additional eligibility filter applied after geometric containment. */
  canContain?: (event: GroupContainEvent) => boolean;
  groupCallbacks?: GroupCallbacks;
}

export interface GroupContainEvent {
  group: GroupNodeMirror;
  node: NodeMirror;
  centerContained: boolean;
  boundsContained: boolean;
}

export interface GroupMembershipEvent {
  group: GroupNodeMirror;
  added: readonly NodeMirror[];
  removed: readonly NodeMirror[];
  /** Direct members only. Use `group.descendants` for the complete subtree. */
  members: readonly NodeMirror[];
}

export interface GroupCallbacks {
  onMembershipChange?: (event: GroupMembershipEvent) => void;
}

export interface GroupMembershipResolutionEvent {
  node: NodeMirror;
  /** Safe eligible candidates, ordered from innermost to outermost. */
  candidates: readonly GroupNodeMirror[];
  defaultParent: GroupNodeMirror | null;
}

export type GroupMembershipResolver = (
  event: GroupMembershipResolutionEvent,
) => GroupNodeMirror | null;

const DEFAULT_GROUP_CONFIG = {
  width: 400,
  height: 300,
  minWidth: 160,
  minHeight: 120,
} satisfies GroupConfig;

/** Orders eligible parents from smallest world-space area to largest, then by stable engine identity. */
function stableGroupOrder(
  left: GroupNodeMirror,
  right: GroupNodeMirror,
): number {
  const areaDelta =
    rectArea(left.hitBox.getWorldBoundsSnapshot()) -
    rectArea(right.hitBox.getWorldBoundsSnapshot());
  return areaDelta || String(left.id).localeCompare(String(right.id));
}

/** Applies the membership resolver to ordered eligible groups, rejecting an out-of-set result. */
function resolveParent(
  node: NodeMirror,
  candidates: GroupNodeMirror[],
  resolver: GroupMembershipResolver | null,
): GroupNodeMirror | null {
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
  node: GroupNodeMirror,
  parent: GroupNodeMirror,
  nextParents: Map<NodeMirror, GroupNodeMirror>,
): boolean {
  let ancestor: GroupNodeMirror | undefined = parent;
  const visited = new Set<GroupNodeMirror>();
  while (ancestor && !visited.has(ancestor)) {
    if (ancestor === node) return true;
    visited.add(ancestor);
    ancestor = nextParents.get(ancestor);
  }
  return false;
}

/** Return the node's settled, exclusive direct parent group. */
export function getParentGroup(node: NodeMirror): GroupNodeMirror | null {
  return getGraphRegistry(node.engine).parentGroups.get(node) ?? null;
}

/**
 * Override automatic innermost-group selection for one engine.
 * The resolver may return one of `event.candidates` or `null`.
 */
export function setGroupMembershipResolver(
  engine: Engine,
  resolver: GroupMembershipResolver,
): () => void {
  const mirror = getGraphRegistry(engine);
  mirror.membershipResolver = resolver;
  const refresh = () => {
    // Any live group re-derives the whole engine's membership forest.
    mirror.groups[0]?.refreshMembership(true);
  };
  refresh();

  return () => {
    if (mirror.membershipResolver !== resolver) return;
    mirror.membershipResolver = null;
    refresh();
  };
}

// A box with settled geometric membership. Membership is exclusive: each node
// has one direct parent, while nested groups form a recursive tree.
class GroupNodeMirror extends NodeMirror {
  #members: Set<NodeMirror> = new Set();
  #carry: NodeMirror[] = [];
  #carryOrigins = new Map<NodeMirror, { x: number; y: number }>();
  #carryGroupOrigin = { x: 0, y: 0 };
  #groupCallbacks: GroupCallbacks;
  #groupConfig: GroupConfig;

  /** Rebuilds exclusive group membership and publishes deltas only after every parent relation is installed. */
  static #reconcileMembership(
    source: GroupNodeMirror,
    fireDelta: boolean,
  ): void {
    const mirror = getGraphRegistry(source.engine);
    if (mirror.reconcilingMembership) return;
    mirror.reconcilingMembership = true;

    try {
      const groups = [...mirror.groups];
      const nextMembers = new Map<GroupNodeMirror, Set<NodeMirror>>(
        groups.map((group) => [group, new Set()]),
      );
      const nextParents = new Map<NodeMirror, GroupNodeMirror>();

      const nodes = mirror.nodes;
      const groupNodes = [...groups].sort(stableGroupOrder);
      const ordinaryNodes = nodes.filter(
        (node) => !(node instanceof GroupNodeMirror),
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
          mirror.membershipResolver,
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
          mirror.membershipResolver,
        );
        if (!parent) continue;
        nextMembers.get(parent)?.add(node);
        nextParents.set(node, parent);
      }

      const deltas = groups.map((group) => {
        const previous = group.#members;
        const next = nextMembers.get(group) ?? new Set<NodeMirror>();
        return {
          group,
          next,
          added: [...next].filter((node) => !previous.has(node)),
          removed: [...previous].filter((node) => !next.has(node)),
        };
      });

      for (const node of nodes) {
        const parent = nextParents.get(node);
        if (parent) mirror.parentGroups.set(node, parent);
        else mirror.parentGroups.delete(node);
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
      mirror.reconcilingMembership = false;
    }
  }

  /** Registers a group with resolved geometry limits and its own membership callbacks. */
  constructor(
    engine: Engine,
    parent: BaseObject | null,
    config: GroupConfig = {},
  ) {
    const merged = mergeDefined<GroupConfig>(
      { ...DEFAULT_GROUP_CONFIG },
      config,
    );
    super(engine, parent, merged);
    this.#groupConfig = merged;
    this.#groupCallbacks = merged.groupCallbacks ?? {};
  }

  /** Registers group membership only while the group is active. */
  protected override hydrateResources(): void {
    super.hydrateResources();
    const registry = getGraphRegistry(this.engine);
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
  get members(): ReadonlySet<NodeMirror> {
    return this.#members;
  }

  /** Every settled member below this group, recursively and without duplicates. */
  get descendants(): ReadonlySet<NodeMirror> {
    const result = new Set<NodeMirror>();
    const visit = (group: GroupNodeMirror): void => {
      for (const member of group.#members) {
        if (result.has(member)) continue;
        result.add(member);
        if (member instanceof GroupNodeMirror) visit(member);
      }
    };
    visit(this);
    return result;
  }

  get parentGroup(): GroupNodeMirror | null {
    return getParentGroup(this);
  }

  /** Applies center containment for nodes, full containment for groups, then application policy. */
  allowsMembership(node: NodeMirror): boolean {
    const box = this.hitBox.getWorldBoundsSnapshot();
    const nodeBounds = node.hitBox.getWorldBoundsSnapshot();
    const centerContained = pointIntersectsRect(nodeBounds.center, box);
    const boundsContained = rectContainsRect(box, nodeBounds);

    // Ordinary nodes use center containment. A nested group must fit completely
    // so partially overlapping peers cannot become a parent/child pair.
    if (node instanceof GroupNodeMirror ? !boundsContained : !centerContained) {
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

  /** Reconciles the whole engine’s group forest and optionally reports membership deltas. */
  refreshMembership(fireDelta: boolean): void {
    GroupNodeMirror.#reconcileMembership(this, fireDelta);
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
  protected override containsSelectionDragNode(node: NodeMirror): boolean {
    return this.descendants.has(node);
  }

  /** Returns the group and every carried participant once for a geometry commit. */
  protected override selectionDragNodes(): NodeMirror[] {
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
    const mirror = getGraphRegistry(this.engine);
    const index = mirror.groups.indexOf(this);
    if (index >= 0) mirror.groups.splice(index, 1);
    for (const member of this.#carry) member.detachTransformFromGroup();
    this.#carry = [];
    this.#carryOrigins.clear();
    mirror.parentGroups.delete(this);

    mirror.groups[0]?.refreshMembership(true);
    super.destroyResources(removeElement);
  }
}

export { GroupNodeMirror };
