// Credits to Lean Rada for the collision detection algorithm article
// https://leanrada.com/

import { BaseObject, CoreObject } from "./object";
import { createEventCallbackProxy } from "./util";
import type { Engine } from "./engine";
import {
  circlesIntersectValues,
  pointIntersectsBounds,
  pointIntersectsCircleValues,
  rectBoundsIntersect,
  rectBoundsIntersectCircle,
  type Bounds,
  type Point,
} from "./geometry";

type ColliderType = "rect" | "circle" | "point";

/**
 * A collider's cached world-space bounds.
 *
 * `x`/`y` are always the top-left corner and `width`/`height` span the
 * bounds, for every shape. `center` is the rectangle center, or the circle
 * or point position; `radius` is zero for non-circles.
 */
interface ColliderBounds extends Bounds {
  readonly center: Point;
  readonly radius: number;
}

const EMPTY_COLLIDER_BOUNDS: ColliderBounds = Object.freeze({
  x: 0,
  y: 0,
  width: 0,
  height: 0,
  left: 0,
  top: 0,
  right: 0,
  bottom: 0,
  center: Object.freeze({ x: 0, y: 0 }),
  radius: 0,
});

interface CollisionEventCallbacks {
  contactDetected:
    null | ((thisObject: Collider, otherObject: Collider) => void);
  contactStarted:
    null | ((thisObject: Collider, otherObject: Collider) => void);
  contactEnded: null | ((thisObject: Collider, otherObject: Collider) => void);
}

class ColliderEvents {
  #collider: CollisionEventCallbacks;

  collider: CollisionEventCallbacks;

  constructor(object: BaseObject) {
    this.#collider = {
      contactDetected: null,
      contactStarted: null,
      contactEnded: null,
    };
    this.collider = createEventCallbackProxy(
      object,
      this.#collider,
      null,
      (callback) => object.engine.runCallback(callback, "collision"),
    );
  }
}

const currentCollisionMap = new WeakMap<Collider, Set<Collider>>();
const iterationCollisionMap = new WeakMap<Collider, Set<Collider>>();

/** Returns the live contacts retained from the previous collision sweep. */
function currentCollisionsFor(collider: Collider): Set<Collider> {
  let collisions = currentCollisionMap.get(collider);
  if (!collisions) {
    collisions = new Set();
    currentCollisionMap.set(collider, collisions);
  }
  return collisions;
}

/** Returns the working contacts discovered during the current sweep. */
function iterationCollisionsFor(collider: Collider): Set<Collider> {
  let collisions = iterationCollisionMap.get(collider);
  if (!collisions) {
    collisions = new Set();
    iterationCollisionMap.set(collider, collisions);
  }
  return collisions;
}

/** Reports a contact and records whether it first appeared during this sweep. */
function handleColliderCollision(thisObject: Collider, otherObject: Collider) {
  thisObject.event.collider.contactDetected?.(thisObject, otherObject);
  if (!thisObject.parent.engine.hydrated) return;
  const currentCollisions = currentCollisionsFor(thisObject);
  if (!currentCollisions.has(otherObject)) {
    thisObject.event.collider.contactStarted?.(thisObject, otherObject);
    currentCollisions.add(otherObject);
  }
  iterationCollisionsFor(thisObject).add(otherObject);
}

/** Reports lost contacts and clears the working set for the next sweep. */
function finishColliderCollisionIteration(collider: Collider) {
  const currentCollisions = currentCollisionsFor(collider);
  const iterationCollisions = iterationCollisionsFor(collider);
  for (const currentCollision of [...currentCollisions]) {
    if (!iterationCollisions.has(currentCollision)) {
      collider.event.collider.contactEnded?.(collider, currentCollision);
      currentCollisions.delete(currentCollision);
    }
  }
  iterationCollisions.clear();
}

/** Removes a destroyed collider from another collider's tracked contact sets. */
function forgetColliderCollision(thisObject: Collider, otherObject: Collider) {
  currentCollisionsFor(thisObject).delete(otherObject);
  iterationCollisionsFor(thisObject).delete(otherObject);
}

/**
 * Base class for all collision shapes.
 *
 * Provides collision detection, event callbacks, and position tracking relative to parent objects.
 * Colliders are automatically registered with the global collision engine.
 *
 * Collision events:
 * - `contactDetected`: Called every frame while colliding
 * - `contactStarted`: Called once when collision starts
 * - `contactEnded`: Called once when collision ends
 */
class Collider extends CoreObject {
  #parent: BaseObject;
  #width: number;
  #height: number;
  #event: ColliderEvents;
  #shapeVersion: number = 0;
  #cachedBoundsShapeVersion: number = -1;
  #cachedBoundsTransformEpoch: number = -1;
  #cachedBounds: ColliderBounds = EMPTY_COLLIDER_BOUNDS;

  type: ColliderType;

  constructor(
    engine: Engine,
    parent: BaseObject,
    type: ColliderType,
    localX: number,
    localY: number,
  ) {
    super(engine);
    this.#parent = parent;
    this.type = type;
    this.#width = 0;
    this.#height = 0;
    this.localTransform = { x: localX, y: localY };
    this.setTransformParent(parent, false);
    this.#event = new ColliderEvents(this.parent);
  }

  get parent(): BaseObject {
    return this.#parent;
  }

  set parent(parent: BaseObject) {
    this.setTransformParent(parent, false);
    this.#parent = parent;
  }

  get event(): ColliderEvents {
    return this.#event;
  }

  get width(): number {
    return this.#width;
  }

  set width(width: number) {
    this.#width = width;
    this.#markShapeChange();
  }

  get height(): number {
    return this.#height;
  }

  set height(height: number) {
    this.#height = height;
    this.#markShapeChange();
  }

  /** Reuses world bounds until either the shape or its transform hierarchy changes. */
  get worldBoundsSnapshot(): ColliderBounds {
    if (
      this.#cachedBoundsShapeVersion === this.#shapeVersion &&
      this.#cachedBoundsTransformEpoch === this.getTransformEpoch()
    ) {
      return this.#cachedBounds;
    }

    const transform = this.getWorldTransform();
    const radius =
      this.localRadius *
      Math.max(Math.abs(transform.scaleX), Math.abs(transform.scaleY));
    const rightEdge = transform.x + this.#width * transform.scaleX;
    const bottomEdge = transform.y + this.#height * transform.scaleY;
    let left: number;
    let right: number;
    let top: number;
    let bottom: number;
    if (this.type === "circle") {
      left = transform.x - radius;
      right = transform.x + radius;
      top = transform.y - radius;
      bottom = transform.y + radius;
    } else {
      // Mirrored rectangles keep normalized bounds; point extents remain zero.
      left = Math.min(transform.x, rightEdge);
      right = Math.max(transform.x, rightEdge);
      top = Math.min(transform.y, bottomEdge);
      bottom = Math.max(transform.y, bottomEdge);
    }

    const width = right - left;
    const height = bottom - top;

    this.#cachedBounds = Object.freeze({
      x: left,
      y: top,
      width,
      height,
      left,
      top,
      right,
      bottom,
      center:
        this.type === "rect"
          ? Object.freeze({ x: left + width / 2, y: top + height / 2 })
          : Object.freeze({ x: transform.x, y: transform.y }),
      radius,
    });
    this.#cachedBoundsShapeVersion = this.#shapeVersion;
    this.#cachedBoundsTransformEpoch = this.getTransformEpoch();
    return this.#cachedBounds;
  }

  /**
   * Returns true if this collider is currently intersecting the given collider.
   * Updated every frame by the collision engine — no manual check needed.
   */
  isCollidingWith(other: Collider): boolean {
    return currentCollisionsFor(this).has(other);
  }

  /**
   * Returns a readonly set of all colliders currently intersecting this one.
   * Updated every frame by the collision engine.
   */
  get currentCollisions(): ReadonlySet<Collider> {
    return currentCollisionsFor(this);
  }

  get worldWidth(): number {
    return this.worldBoundsSnapshot.width;
  }

  get worldHeight(): number {
    return this.worldBoundsSnapshot.height;
  }

  get worldRadius(): number {
    return this.worldBoundsSnapshot.radius;
  }

  get worldLeft(): number {
    return this.worldBoundsSnapshot.left;
  }

  get worldRight(): number {
    return this.worldBoundsSnapshot.right;
  }

  get worldTop(): number {
    return this.worldBoundsSnapshot.top;
  }

  get worldBottom(): number {
    return this.worldBoundsSnapshot.bottom;
  }

  /**
   * Returns the number of colliders currently intersecting this one.
   * Updated every frame by the collision engine.
   */
  get collisionCount(): number {
    return currentCollisionsFor(this).size;
  }

  /**
   * Synchronous world-space point test against this collider's cached bounds.
   * Unlike currentCollisions/isCollidingWith it does NOT depend on the per-frame
   * collision sweep, so it is safe to call at pointerdown for a hitbox that was
   * just moved (e.g. a resize handle following its node).
   */
  containsWorldPoint(x: number, y: number): boolean {
    const bounds = this.worldBoundsSnapshot;
    if (this.type === "circle") {
      return pointIntersectsCircleValues(
        x,
        y,
        bounds.center.x,
        bounds.center.y,
        bounds.radius,
      );
    }
    return pointIntersectsBounds(
      x,
      y,
      bounds.left,
      bounds.top,
      bounds.right,
      bounds.bottom,
    );
  }

  /** Registers this shape only for its owner's active runtime lifetime. */
  protected override hydrateResources(): void {
    super.hydrateResources();
    const collision = this.engine.collisionEngine;
    collision?.addCollider(this);
    this.ownHydrationCleanup(() => {
      collision?.removeCollider(this.id);
      currentCollisionMap.delete(this);
      iterationCollisionMap.delete(this);
    });
  }

  protected get localRadius(): number {
    return 0;
  }

  /** Invalidates cached bounds after a dimension or radius changes. */
  protected markShapeChange() {
    this.#markShapeChange();
  }

  /** Keeps base dimension invalidation independent of subclass hook overrides. */
  #markShapeChange() {
    this.#shapeVersion++;
  }
}

/**
 * Rectangular collision shape.
 *
 * Defines an axis-aligned bounding box for collision detection.
 * Dimensions are specified by width and height.
 */
class RectCollider extends Collider {
  constructor(
    engine: Engine,
    parent: BaseObject,
    localX: number,
    localY: number,
    width: number,
    height: number,
  ) {
    super(engine, parent, "rect", localX, localY);
    this.width = width;
    this.height = height;
  }
}

/**
 * Circular collision shape.
 *
 * Defines a circle for collision detection. The circle is centered at the collider's position
 * with the specified radius.
 */
class CircleCollider extends Collider {
  #radius: number = 0;

  constructor(
    engine: Engine,
    parent: BaseObject,
    localX: number,
    localY: number,
    radius: number,
  ) {
    super(engine, parent, "circle", localX, localY);
    this.radius = radius;
  }

  get radius(): number {
    return this.#radius;
  }

  set radius(radius: number) {
    this.#radius = radius;
    this.markShapeChange();
  }

  protected get localRadius(): number {
    return this.#radius;
  }
}

/**
 * Point collision shape.
 *
 * Defines a single point for collision detection. Useful for precise hit detection
 * or checking if a position overlaps with other colliders.
 */
class PointCollider extends Collider {
  constructor(
    engine: Engine,
    parent: BaseObject,
    localX: number,
    localY: number,
  ) {
    super(engine, parent, "point", localX, localY);
  }
}

interface SweepEndpoint {
  collider: Collider;
  x: number;
  isStart: boolean;
}

/**
 * Manages collision detection for all colliders in the scene.
 *
 * Uses a sweep-and-prune algorithm for efficient broad-phase collision detection.
 * Supports multiple collision shapes (rectangle, circle, point) and triggers
 * appropriate callbacks when collisions are detected.
 *
 * The engine automatically:
 * - Tracks active collisions
 * - Triggers contactStarted when collisions start
 * - Triggers contactDetected every frame while colliding
 * - Triggers contactEnded when collisions end
 */
class CollisionEngine {
  #collidersById: Map<string, Collider> = new Map();
  #colliders: Collider[] = [];
  #sortedXCoordinates: SweepEndpoint[] = [];

  /** Registers a collider once, preserving registration order for point queries. */
  addCollider(object: Collider) {
    if (this.#collidersById.has(object.id)) {
      return;
    }

    this.#collidersById.set(object.id, object);
    this.#colliders.push(object);
    const bounds = object.worldBoundsSnapshot;
    this.#sortedXCoordinates.push({
      collider: object,
      x: bounds.left,
      isStart: true,
    });
    this.#sortedXCoordinates.push({
      collider: object,
      x: bounds.right,
      isStart: false,
    });
  }

  /** Removes sweep endpoints and forgets the collider in surviving contact sets. */
  removeCollider(id: string) {
    const object = this.#collidersById.get(id);
    this.#collidersById.delete(id);
    this.#colliders = this.#colliders.filter((obj) => obj.id !== id);
    this.#sortedXCoordinates = this.#sortedXCoordinates.filter(
      (entry) => entry.collider.id !== id,
    );

    if (!object) {
      return;
    }

    for (const collider of this.#colliders) {
      forgetColliderCollision(collider, object);
    }
  }

  /**
   * Returns every registered collider containing a world-space point.
   *
   * The query reads each collider's current transform/shape snapshot directly,
   * so it does not depend on detectCollisions() having run this frame. Results
   * preserve collider registration order and are intentionally unfiltered;
   * callers own any label, admission, or input-target policy.
   */
  queryPoint(point: Point): Collider[] {
    return this.#colliders.filter((collider) =>
      collider.containsWorldPoint(point.x, point.y),
    );
  }

  /** Refreshes sweep endpoints from current shape and transform snapshots. */
  #updateXCoordinates() {
    for (const entry of this.#sortedXCoordinates) {
      const bounds = entry.collider.worldBoundsSnapshot;
      entry.x = entry.isStart ? bounds.left : bounds.right;
    }
  }

  /** Runs an x-axis broad-phase sweep and publishes each pair's contact lifecycle. */
  detectCollisions() {
    this.#updateXCoordinates();
    this.#sortedXCoordinates.sort((a, b) => a.x - b.x);
    const activeColliders: Set<Collider> = new Set();
    let collisionIndex = 0;
    // Sweep through the sorted X coordinates
    for (const entry of this.#sortedXCoordinates) {
      if (entry.isStart) {
        // Check if any objects in the local collisions set are intersecting with the current object
        for (const collider of activeColliders) {
          if (this.isIntersecting(entry.collider, collider)) {
            handleColliderCollision(entry.collider, collider);
            if (!entry.collider.parent.engine.hydrated) return;
            handleColliderCollision(collider, entry.collider);
            if (!collider.parent.engine.hydrated) return;

            // Debug: draw line between colliding collider centers
            const centerA = entry.collider.worldBoundsSnapshot.center;
            const centerB = collider.worldBoundsSnapshot.center;
            entry.collider.parent.addDebugLine(
              centerA.x,
              centerA.y,
              centerB.x,
              centerB.y,
              "rgba(255, 50, 50, 0.35)",
              false,
              `collision-${collisionIndex++}`,
              1,
              "collisions",
            );
          }
        }
        activeColliders.add(entry.collider);
      } else {
        activeColliders.delete(entry.collider);
      }
    }
    // Check if any collisions ended
    for (const entry of this.#sortedXCoordinates) {
      if (!entry.isStart) {
        continue;
      }
      finishColliderCollisionIteration(entry.collider);
    }
  }

  /** Tests a shape pair against its current world bounds without waiting for a sweep. */
  isIntersecting(colliderA: Collider, colliderB: Collider) {
    if (colliderA.type === "rect" && colliderB.type === "rect") {
      return this.#isRectIntersecting(colliderA, colliderB);
    } else if (colliderA.type === "circle" && colliderB.type === "circle") {
      return this.#isCircleIntersecting(
        colliderA as CircleCollider,
        colliderB as CircleCollider,
      );
    } else if (colliderA.type === "rect" && colliderB.type === "circle") {
      return this.#isRectCircleIntersecting(
        colliderA as RectCollider,
        colliderB as CircleCollider,
      );
    } else if (colliderA.type === "circle" && colliderB.type === "rect") {
      return this.#isRectCircleIntersecting(
        colliderB as RectCollider,
        colliderA as CircleCollider,
      );
    } else if (colliderA.type === "rect" && colliderB.type === "point") {
      return this.#isRectPointIntersecting(
        colliderA as RectCollider,
        colliderB as PointCollider,
      );
    } else if (colliderA.type === "point" && colliderB.type === "rect") {
      return this.#isRectPointIntersecting(
        colliderB as RectCollider,
        colliderA as PointCollider,
      );
    } else if (colliderA.type === "point" && colliderB.type === "circle") {
      return this.#isCirclePointIntersecting(
        colliderB as CircleCollider,
        colliderA as PointCollider,
      );
    } else if (colliderA.type === "circle" && colliderB.type === "point") {
      return this.#isCirclePointIntersecting(
        colliderA as CircleCollider,
        colliderB as PointCollider,
      );
    } else if (colliderA.type === "point" && colliderB.type === "point") {
      return this.#isPointPointIntersecting(
        colliderA as PointCollider,
        colliderB as PointCollider,
      );
    }

    return false;
  }

  /** Tests positive rectangle overlap, excluding self-contact. */
  #isRectIntersecting(a: Collider, b: Collider) {
    const boundsA = a.worldBoundsSnapshot;
    const boundsB = b.worldBoundsSnapshot;
    return (
      a.id !== b.id &&
      rectBoundsIntersect(
        boundsA.left,
        boundsA.top,
        boundsA.right,
        boundsA.bottom,
        boundsB.left,
        boundsB.top,
        boundsB.right,
        boundsB.bottom,
      )
    );
  }

  /** Includes circle tangency to rectangle sides and corners. */
  #isRectCircleIntersecting(rect: RectCollider, circle: CircleCollider) {
    const rectBounds = rect.worldBoundsSnapshot;
    const circleBounds = circle.worldBoundsSnapshot;
    return rectBoundsIntersectCircle(
      rectBounds.left,
      rectBounds.top,
      rectBounds.right,
      rectBounds.bottom,
      circleBounds.center.x,
      circleBounds.center.y,
      circleBounds.radius,
    );
  }

  /** Tests point containment against inclusive rectangle edges. */
  #isRectPointIntersecting(rect: RectCollider, point: PointCollider) {
    const rectBounds = rect.worldBoundsSnapshot;
    const pointBounds = point.worldBoundsSnapshot;
    return pointIntersectsBounds(
      pointBounds.center.x,
      pointBounds.center.y,
      rectBounds.left,
      rectBounds.top,
      rectBounds.right,
      rectBounds.bottom,
    );
  }

  /** Tests point containment against an inclusive circle boundary. */
  #isCirclePointIntersecting(circle: CircleCollider, point: PointCollider) {
    const circleBounds = circle.worldBoundsSnapshot;
    const pointBounds = point.worldBoundsSnapshot;
    return pointIntersectsCircleValues(
      pointBounds.center.x,
      pointBounds.center.y,
      circleBounds.center.x,
      circleBounds.center.y,
      circleBounds.radius,
    );
  }

  /** Tests circle overlap or tangency, excluding self-contact. */
  #isCircleIntersecting(circleA: CircleCollider, circleB: CircleCollider) {
    if (circleA.id === circleB.id) {
      return false;
    }
    const boundsA = circleA.worldBoundsSnapshot;
    const boundsB = circleB.worldBoundsSnapshot;
    return circlesIntersectValues(
      boundsA.center.x,
      boundsA.center.y,
      boundsA.radius,
      boundsB.center.x,
      boundsB.center.y,
      boundsB.radius,
    );
  }

  /** Tests distinct points for an identical world position. */
  #isPointPointIntersecting(pointA: PointCollider, pointB: PointCollider) {
    if (pointA.id === pointB.id) {
      return false;
    }
    const boundsA = pointA.worldBoundsSnapshot;
    const boundsB = pointB.worldBoundsSnapshot;
    return (
      boundsA.center.x === boundsB.center.x &&
      boundsA.center.y === boundsB.center.y
    );
  }
}

export {
  type ColliderBounds,
  CollisionEngine,
  Collider,
  RectCollider,
  CircleCollider,
  PointCollider,
};
