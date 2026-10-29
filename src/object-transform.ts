import type { CoreObject, TransformProperty } from "./object";

type ReadonlyTransformProperty = Readonly<TransformProperty>;
let transformEpoch = 0;

/** Returns the shared composition revision used by derived geometry caches. */
export function currentTransformEpoch(): number {
  return transformEpoch;
}

/** Composes local transforms into a reusable world-transform cache. */
export class ObjectTransform {
  #owner: CoreObject;
  #parentTransform: ObjectTransform | null = null;
  #local: TransformProperty = {
    x: 0,
    y: 0,
    scaleX: 1,
    scaleY: 1,
  };
  #cachedWorld: TransformProperty = {
    x: 0,
    y: 0,
    scaleX: 1,
    scaleY: 1,
  };
  #cachedWorldEpoch: number = -1;

  constructor(owner: CoreObject) {
    this.#owner = owner;
  }

  /** Returns the cached world transform; callers must not retain it as a snapshot. */
  get world(): ReadonlyTransformProperty {
    return this.#getCachedWorld();
  }

  /** Replaces local state to produce this world transform and notifies the owner. */
  set world(transform: TransformProperty) {
    this.#local = this.#worldToLocal(transform);
    this.#markLocalChange();
    this.#owner.notifyTransformChange();
  }

  /** Returns the owned local record. Assign local to refresh cached composition. */
  get local(): TransformProperty {
    return this.#local;
  }

  /** Adopts a local transform record and invalidates derived world transforms. */
  set local(transform: TransformProperty) {
    this.#local = transform;
    this.#markLocalChange();
  }

  /** Refreshes the reusable world record after any transform-tree mutation. */
  #getCachedWorld(): TransformProperty {
    if (this.#cachedWorldEpoch === transformEpoch) {
      return this.#cachedWorld;
    }

    const parentWorld = this.#parentTransform
      ? this.#parentTransform.#getCachedWorld()
      : null;
    if (parentWorld) {
      this.#cachedWorld.x = parentWorld.x + this.#local.x * parentWorld.scaleX;
      this.#cachedWorld.y = parentWorld.y + this.#local.y * parentWorld.scaleY;
      this.#cachedWorld.scaleX = parentWorld.scaleX * this.#local.scaleX;
      this.#cachedWorld.scaleY = parentWorld.scaleY * this.#local.scaleY;
    } else {
      this.#cachedWorld.x = this.#local.x;
      this.#cachedWorld.y = this.#local.y;
      this.#cachedWorld.scaleX = this.#local.scaleX;
      this.#cachedWorld.scaleY = this.#local.scaleY;
    }
    this.#cachedWorldEpoch = transformEpoch;
    return this.#cachedWorld;
  }

  /** Resolves world values against the current parent, rejecting zero-scale inversion. */
  #worldToLocal(transform: TransformProperty): TransformProperty {
    const parentTransform = this.#parentTransform
      ? this.#parentTransform.#getCachedWorld()
      : null;
    if (!parentTransform) {
      return { ...transform };
    }

    if (parentTransform.scaleX === 0 || parentTransform.scaleY === 0) {
      throw new Error("Cannot set world transform under a zero-scale parent.");
    }

    return {
      x: (transform.x - parentTransform.x) / parentTransform.scaleX,
      y: (transform.y - parentTransform.y) / parentTransform.scaleY,
      scaleX: transform.scaleX / parentTransform.scaleX,
      scaleY: transform.scaleY / parentTransform.scaleY,
    };
  }

  /** Invalidates composition and collider caches throughout the transform tree. */
  #markLocalChange() {
    transformEpoch++;
  }

  /** Changes the composition parent without converting the owned local values. */
  setParentTransform(parent: CoreObject | null) {
    this.#parentTransform = parent ? (parent.transform ?? null) : null;
    this.#markLocalChange();
  }
}
