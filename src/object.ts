import type { AnimationInterface } from "./animation";
import type { Collider } from "./collision";
import type { Engine } from "./engine";
import type { InputEventCallback } from "./input";
import type { ElementBox } from "./geometry";
import { GlobalManager } from "./global";
import {
  EMPTY_ELEMENT_BOX,
  EventProxyFactory,
  generateTransformString,
  measureElementBox,
  parseTransformOrigin,
  parseTransformString,
  setDomStyle,
} from "./util";

export type FrameReadStages = "READ_1" | "READ_2" | "READ_3";
export type FrameWriteStages = "WRITE_1" | "WRITE_2" | "WRITE_3";
export type FrameStages = FrameReadStages | FrameWriteStages;
export type FrameTaskCallback = () => void | Promise<void>;
export type TransformSpace = "world" | "local";
export type DomElement = HTMLElement | SVGElement;

export interface DomEvent {
  onAssignDom: null | (() => void);
  onResize: null | (() => void);
  onAfterReadDom: null | ((stage: FrameReadStages) => void);
}

export interface FrameStats {
  timestamp: number;
}

export interface TransformProperty {
  x: number;
  y: number;
  scaleX: number;
  scaleY: number;
}

type ReadonlyTransformProperty = Readonly<TransformProperty>;

let transformEpoch = 0;
const animationOwnerMap = new WeakMap<AnimationInterface, BaseObject>();

class EventCallback {
  #object: BaseObject;
  #global: InputEventCallback;
  #input: InputEventCallback;
  #dom: DomEvent;

  global: InputEventCallback;
  input: InputEventCallback;
  dom: DomEvent;

  constructor(object: BaseObject) {
    this.#object = object;
    this.#global = {
      keyDown: null,
      pointerDown: null,
      pointerMove: null,
      pointerUp: null,
      mouseWheel: null,
      drag: null,
      pinch: null,
      dragStart: null,
      dragEnd: null,
      pinchStart: null,
      pinchEnd: null,
    };
    this.global = new Proxy(this.#global, {
      set: (_, prop: any, value: CallableFunction | null) => {
        if (value == null) {
          this.#object.engine?.input.unsubscribeGlobalCursorEvent(
            prop,
            this.#object.id,
          );
          Object.assign(this.#global, { [prop]: null });
        } else {
          const callback = (value as any).bind(this.#object);
          this.#object.engine?.input.subscribeGlobalCursorEvent(
            prop,
            this.#object.id,
            callback,
            this.#object.engine,
          );
          Object.assign(this.#global, { [prop]: callback });
        }
        return true;
      },
    });
    this.#input = {
      keyDown: null,
      pointerDown: null,
      pointerMove: null,
      pointerUp: null,
      mouseWheel: null,
      dragStart: null,
      drag: null,
      dragEnd: null,
      pinchStart: null,
      pinch: null,
      pinchEnd: null,
    };
    this.input = EventProxyFactory<BaseObject, InputEventCallback>(
      this.#object,
      this.#input,
    );
    this.#dom = {
      onAssignDom: null,
      onResize: null,
      onAfterReadDom: null,
    };
    this.dom = EventProxyFactory<BaseObject, DomEvent>(this.#object, this.#dom);
  }

  /** @internal Whether this object already owns a callback for an input event. */
  hasInputCallback(event: keyof InputEventCallback): boolean {
    return this.#input[event] !== null;
  }

  /** @internal Whether this object owns a root-scoped callback for an input event. */
  hasGlobalCallback(event: keyof InputEventCallback): boolean {
    return this.#global[event] !== null;
  }

  /** @internal The bound callback currently installed for an input event. */
  inputCallback<Event extends keyof InputEventCallback>(
    event: Event,
  ): InputEventCallback[Event] {
    return this.#input[event];
  }

  /** @internal The bound root-scoped callback installed for an input event. */
  globalCallback<Event extends keyof InputEventCallback>(
    event: Event,
  ): InputEventCallback[Event] {
    return this.#global[event];
  }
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
  getWorld(): ReadonlyTransformProperty {
    return this.#getCachedWorld();
  }

  /** Replaces local state to produce this world transform and notifies the owner. */
  setWorld(transform: TransformProperty) {
    this.#local = this.#worldToLocal(transform);
    this.#markLocalChange();
    this.#owner.notifyTransformChange();
  }

  /** Returns the owned local record. Use setLocal to invalidate cached composition. */
  getLocal(): TransformProperty {
    return this.#local;
  }

  /** Adopts a local transform record and invalidates derived world transforms. */
  setLocal(transform: TransformProperty) {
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

/**
 * Shared transform node for engine objects.
 *
 * CoreObject owns engine/global references and world/local transform
 * composition. Higher-level classes decide how much of the hierarchy is
 * exposed through their public APIs.
 */
export class CoreObject {
  #global!: GlobalManager;
  #engine!: Engine;
  #transform: ObjectTransform;
  #transformParent: CoreObject | null = null;
  #transformChildren: CoreObject[] = [];

  constructor(engine: Engine) {
    const global = engine.global;
    if (!global) {
      throw new Error("CoreObject requires an active Engine instance.");
    }
    this.#engine = engine;
    this.#global = global;
    this.#transform = new ObjectTransform(this);
  }

  get global(): GlobalManager {
    return this.#global;
  }

  set global(global: GlobalManager) {
    this.#global = global;
  }

  get engine(): Engine {
    return this.#engine;
  }

  set engine(engine: Engine) {
    this.#engine = engine;
  }

  get transformParent(): CoreObject | null {
    return this.#transformParent;
  }

  get transformChildren(): readonly CoreObject[] {
    return this.#transformChildren;
  }

  get transform(): ObjectTransform {
    return this.#transform;
  }

  get worldTransform(): TransformProperty {
    return this.#transform.getWorld();
  }

  set worldTransform(transform: {
    x?: number;
    y?: number;
    scaleX?: number;
    scaleY?: number;
  }) {
    this.#transform.setWorld({
      x: transform.x ?? this.worldTransform.x,
      y: transform.y ?? this.worldTransform.y,
      scaleX: transform.scaleX ?? this.worldTransform.scaleX,
      scaleY: transform.scaleY ?? this.worldTransform.scaleY,
    });
  }

  get localTransform(): TransformProperty {
    return this.#transform.getLocal();
  }

  set localTransform(transform: {
    x?: number;
    y?: number;
    scaleX?: number;
    scaleY?: number;
  }) {
    this.#transform.setLocal({
      x: transform.x ?? this.localTransform.x,
      y: transform.y ?? this.localTransform.y,
      scaleX: transform.scaleX ?? this.localTransform.scaleX,
      scaleY: transform.scaleY ?? this.localTransform.scaleY,
    });
  }

  /** Position projected into camera pixels; falls back to the origin without a camera. */
  get cameraPosition(): [number, number] {
    const world = this.worldTransform;
    return this.engine.camera?.getCameraFromWorld(world.x, world.y) ?? [0, 0];
  }

  set cameraPosition(position: [number, number]) {
    const world = this.engine?.camera?.getWorldFromCamera(...position) ?? [
      0, 0,
    ];
    this.worldTransform = { x: world[0], y: world[1] };
  }

  get screenPosition(): [number, number] {
    return (
      this.engine.camera?.getScreenFromCamera(...this.cameraPosition) ?? [0, 0]
    );
  }

  set screenPosition(position: [number, number]) {
    this.cameraPosition = this.engine?.camera?.getCameraFromScreen(
      ...position,
    ) ?? [0, 0];
  }

  /** Invokes the subclass hook after an authored world-transform change. */
  notifyTransformChange() {
    this.onTransformChange();
  }

  /** Subclasses update dependent geometry after an authored transform changes. */
  protected onTransformChange() {}

  /** Returns the reusable composed world transform for dependent geometry. */
  protected getWorldTransform(): TransformProperty {
    return this.#transform.getWorld();
  }

  /** Returns the shared generation used by derived-geometry caches. */
  protected getTransformEpoch(): number {
    return transformEpoch;
  }

  /** Replaces the complete world transform through the composition owner. */
  protected setWorldTransform(transform: TransformProperty) {
    this.#transform.setWorld(transform);
  }

  /** Reparents the transform tree, optionally keeping the current world geometry. */
  protected setTransformParent(
    parent: CoreObject | null,
    preserveWorld: boolean,
  ) {
    this.#validateNewTransformParent(parent);
    if (parent === this.#transformParent) {
      return;
    }

    const worldTransform = preserveWorld ? this.#transform.getWorld() : null;
    this.#detachTransformParent(false);
    this.#transformParent = parent;
    this.#transform.setParentTransform(parent);
    if (parent) {
      parent.#transformChildren.push(this);
    }

    if (worldTransform) {
      this.#transform.setWorld(worldTransform);
    } else {
      this.notifyTransformChange();
    }
  }

  /** Detaches the transform tree with the requested world-position policy. */
  protected detachTransformParent(preserveWorld: boolean) {
    this.#detachTransformParent(preserveWorld);
  }

  /** Removes both sides of transform parenting before optionally restoring world values. */
  #detachTransformParent(preserveWorld: boolean) {
    if (!this.#transformParent) {
      return;
    }

    const worldTransform = preserveWorld ? this.#transform.getWorld() : null;
    const parent = this.#transformParent;
    parent.#transformChildren = parent.#transformChildren.filter(
      (child) => child !== this,
    );
    this.#transformParent = null;
    this.#transform.setParentTransform(null);

    if (worldTransform) {
      this.#transform.setWorld(worldTransform);
    } else {
      this.notifyTransformChange();
    }
  }

  /** Rejects transform parenting that would introduce a cycle. */
  #validateNewTransformParent(parent: CoreObject | null) {
    if (parent === null) {
      return;
    }

    if (parent === this) {
      throw new Error("An object cannot be parented to itself.");
    }

    let ancestor: CoreObject | null = parent;
    while (ancestor) {
      if (ancestor === this) {
        throw new Error("An object cannot be parented to one of its children.");
      }
      ancestor = ancestor.transformParent;
    }
  }
}

/** A cancellable named group of object-bound callbacks in one render stage. */
export class FrameTask {
  id: string;
  object: BaseObject;
  callback: null | Array<FrameTaskCallback>;

  constructor(
    object: BaseObject,
    callback: null | FrameTaskCallback,
    id: string | null = null,
  ) {
    this.id = id ?? object.global.createId();
    this.object = object;
    this.callback = callback ? [callback.bind(object)] : null;
  }

  /** Appends an object-bound callback, restoring a previously canceled task. */
  addCallback(callback: FrameTaskCallback) {
    if (this.callback) {
      this.callback.push(callback.bind(this.object));
    } else {
      this.callback = [callback.bind(this.object)];
    }
  }

  /** Clears callbacks while leaving the task's queue identity available. */
  cancel() {
    this.callback = null;
  }
}

/**
 * Base class for all objects in the engine.
 */
export class BaseObject extends CoreObject {
  #id!: string;
  #parent: BaseObject | null = null;
  #children: BaseObject[] = [];
  #colliderList: Collider[] = [];
  #animationList: AnimationInterface[] = [];

  event: EventCallback;
  isDeleteRequested = false;

  constructor(engine: Engine, parent: BaseObject | null = null) {
    super(engine);
    this.#id = this.global.createId();
    this.global.registerObject(this);

    this.#colliderList = [];
    this.event = new EventCallback(this);

    if (parent) {
      parent.#attachChild(this, false);
    }
  }

  // Read-only: the id keys the global object table and render-queue task
  // ids, so reassigning it after construction would orphan those entries.
  get id(): string {
    return this.#id;
  }

  get parent(): BaseObject | null {
    return this.#parent;
  }

  set parent(parent: BaseObject | null) {
    this.#setParent(parent, true);
  }

  get children(): BaseObject[] {
    return this.#children;
  }

  set children(children: BaseObject[]) {
    this.#children = children;
  }

  get colliderList(): Collider[] {
    return this.#colliderList;
  }

  set colliderList(colliderList: Collider[]) {
    this.#colliderList = colliderList;
  }

  get animationList(): AnimationInterface[] {
    return this.#animationList;
  }

  set animationList(animationList: AnimationInterface[]) {
    this.#animationList = animationList;
  }

  get animation() {
    if (this.animationList.length === 0) {
      return null;
    }
    return this.animationList[this.animationList.length - 1];
  }

  /**
   * Unregisters this object and releases its colliders, animations, queued work,
   * and parent link. Child objects and DOM teardown have separate lifetimes.
   */
  destroy() {
    this.isDeleteRequested = true;
    for (const collider of [...this.colliderList]) {
      collider.destroy();
    }
    this.colliderList = [];
    this.cancelAnimations();
    for (const queue of Object.values(this.global.queue)) {
      queue.delete(this.id);
    }
    if (this.#parent) {
      this.#parent.removeChild(this);
    }
    this.global.unregisterObject(this);
  }

  /** Reparents a child into this object's public tree while preserving world geometry. */
  appendChild(child: BaseObject) {
    this.#attachChild(child, true);
  }

  /** Detaches a current child from both trees while preserving its world geometry. */
  removeChild(child: BaseObject) {
    if (child.#parent !== this) {
      return;
    }

    child.#detachFromParent(true);
  }

  /**
   * Queues an update callback to be executed during a specific stage of the render pipeline.
   * @param callback - Optional callback function to execute during the stage
   * @param config - Render stage and optional queue identifier
   * @returns The queue entry object
   */
  schedule(
    callback: FrameTaskCallback | null,
    config: {
      stage: FrameStages;
      queueId?: string;
    },
  ): FrameTask {
    const request = new FrameTask(this, callback, config.queueId);
    const queue = this.global.queue[config.stage];
    if (!queue.get(this.id)) {
      queue.set(this.id, new Map());
    }
    queue.get(this.id)!.set(request.id, request);
    return request;
  }

  /** Queues DOM teardown in WRITE_2; this does not unregister the logical object. */
  requestDestroy(): FrameTask {
    return this.schedule(() => this.destroyDom(), {
      stage: "WRITE_2",
      queueId: "destroy",
    });
  }

  /**
   * Write all object properties to the DOM.
   */
  writeDom() {}

  /**
   * Write the CSS transform property of the object.
   * Unlike many other properties, the transform property does not trigger a DOM reflow and is thus more performant.
   * Whenever possible, use this method to write the transform property.
   */
  writeTransform() {}

  /**
   * Destroy the DOM element of the object.
   */
  destroyDom() {}

  /** Parents a collider to this object and registers it with the installed collision engine. */
  addCollider(collider: Collider) {
    if (collider.parent !== this) {
      collider.parent = this;
    }
    if (!this.colliderList.includes(collider)) {
      this.colliderList.push(collider);
    }
    if (!this.engine) {
      return;
    }
    this.engine.collisionEngine?.addObject(collider);
  }

  /**
   * Adds an owned animation to the engine's frame processing without starting
   * playback. Existing owned animations are canceled unless replacement is disabled.
   */
  addAnimation(
    animation: AnimationInterface,
    options: { replaceExisting?: boolean } = {},
  ) {
    this.engine?.enableAnimationEngine();

    const replaceExisting = options.replaceExisting ?? true;

    if (replaceExisting) {
      this.cancelAnimations();
    }

    this.animationList.push(animation);
    animationOwnerMap.set(animation, this);
    this.engine?.animationList.push(animation);
    return animation;
  }

  /** Cancels each owned animation and releases this object's ownership references. */
  cancelAnimations() {
    for (const existingAnimation of [...this.animationList]) {
      existingAnimation.requestDelete = true;
      existingAnimation.cancel();
      this.removeAnimationReference(existingAnimation);
    }
  }

  /** Drops local ownership without canceling playback or editing the engine's active list. */
  removeAnimationReference(animation: AnimationInterface) {
    this.animationList = this.animationList.filter(
      (anim) => anim !== animation,
    );
    animationOwnerMap.delete(animation);
  }

  /**
   * Adds a group of animations controlled together, replacing existing owned
   * animations. The returned group does not start playback automatically.
   */
  async animateSequence(animations: AnimationInterface[]) {
    const { SequenceObject } = await import("./animation");
    const sequence = new SequenceObject();
    for (const animation of animations) {
      sequence.add(animation);
    }
    return this.addAnimation(sequence, { replaceExisting: true });
  }

  /** Returns a fresh wall-clock timestamp for debug rendering. */
  getCurrentStats(): FrameStats {
    return {
      timestamp: Date.now(),
    };
  }

  /**
   * Registers a world-space point marker under an object-scoped ID. Reusing
   * that ID replaces its marker; nonpersistent markers expire after a debug frame.
   */
  addDebugPoint(
    x: number,
    y: number,
    color: string = "red",
    persistent: boolean = false,
    id: string = "",
    tag?: string,
  ) {
    if (!this.engine) return;
    this.engine.debugMarkerList[`${this.id}-${id}`] = {
      objectId: this.id,
      type: "point",
      color: color,
      x,
      y,
      persistent,
      id: `${this.id}-${id}`,
      tag,
    };
  }

  /** Registers or replaces a world-space rectangle marker, optionally filled or outlined. */
  addDebugRect(
    x: number,
    y: number,
    width: number,
    height: number,
    color: string = "red",
    persistent: boolean = false,
    id: string = "",
    filled: boolean = true,
    lineWidth: number = 1,
    tag?: string,
  ) {
    if (!this.engine) return;
    this.engine.debugMarkerList[`${this.id}-${id}`] = {
      objectId: this.id,
      type: "rect",
      color: color,
      x,
      y,
      width,
      height,
      persistent,
      id: `${this.id}-${id}`,
      filled,
      lineWidth,
      tag,
    };
  }

  /** Registers a line between world-space endpoints; stroke and arrow sizes use canvas pixels. */
  addDebugLine(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    color: string = "red",
    persistent: boolean = false,
    id: string = "",
    lineWidth: number = 2,
    tag?: string,
    arrowEnd?: boolean,
    arrowStart?: boolean,
    arrowSize?: number,
  ) {
    if (!this.engine) return;
    this.engine.debugMarkerList[`${this.id}-${id}`] = {
      objectId: this.id,
      type: "line",
      color: color,
      x: x1,
      y: y1,
      x2,
      y2,
      persistent,
      id: `${this.id}-${id}`,
      lineWidth,
      tag,
      arrowEnd,
      arrowStart,
      arrowSize,
    };
  }

  /** Registers or replaces a marker with a world-space center and radius. */
  addDebugCircle(
    x: number,
    y: number,
    radius: number,
    color: string = "red",
    persistent: boolean = false,
    id: string = "",
    tag?: string,
  ) {
    if (!this.engine) return;
    this.engine.debugMarkerList[`${this.id}-${id}`] = {
      objectId: this.id,
      type: "circle",
      color: color,
      x,
      y,
      radius,
      persistent,
      id: `${this.id}-${id}`,
      tag,
    };
  }

  /** Registers or replaces a text marker anchored at a world-space point. */
  addDebugText(
    x: number,
    y: number,
    text: string,
    color: string = "red",
    persistent: boolean = false,
    id: string = "",
    tag?: string,
  ) {
    if (!this.engine) return;
    this.engine.debugMarkerList[`${this.id}-${id}`] = {
      objectId: this.id,
      x,
      y,
      type: "text",
      color: color,
      text,
      persistent,
      id: `${this.id}-${id}`,
      tag,
    };
  }

  /** Removes the marker with this object's scoped ID, including persistent markers. */
  clearDebugMarker(id: string) {
    if (!this.engine) return;
    delete this.engine.debugMarkerList[`${this.id}-${id}`];
  }

  /** Removes every marker owned by this object without affecting other objects. */
  clearAllDebugMarkers() {
    if (!this.engine) return;
    for (const marker of Object.values(this.engine.debugMarkerList)) {
      if (marker.objectId == this.id) {
        delete this.engine.debugMarkerList[marker.id];
      }
    }
  }

  /** Rejects a public-tree parent that would make this object its own ancestor. */
  #validateNewParent(parent: BaseObject | null) {
    if (parent === null) {
      return;
    }

    if (parent === this) {
      throw new Error("An object cannot be parented to itself.");
    }

    let ancestor: BaseObject | null = parent;
    while (ancestor) {
      if (ancestor === this) {
        throw new Error("An object cannot be parented to one of its children.");
      }
      ancestor = ancestor.parent;
    }
  }

  /** Removes both public and transform parent links with the requested geometry policy. */
  #detachFromParent(preserveWorld: boolean) {
    if (!this.#parent) {
      return;
    }

    const parent = this.#parent;
    parent.#children = parent.#children.filter((child) => child !== this);
    this.#parent = null;
    this.setTransformParent(null, preserveWorld);
  }

  /** Adopts a child into both trees, optionally preserving its composed world geometry. */
  #attachChild(child: BaseObject, preserveWorld: boolean) {
    child.#validateNewParent(this);
    if (child.#parent === this) {
      return;
    }

    child.#detachFromPublicParent();
    child.#parent = this;
    this.#children.push(child);
    child.setTransformParent(this, preserveWorld);
  }

  /** Applies a validated public-parent change with an explicit world-preservation policy. */
  #setParent(parent: BaseObject | null, preserveWorld: boolean) {
    this.#validateNewParent(parent);
    if (parent === this.#parent) {
      return;
    }

    if (parent) {
      parent.#attachChild(this, preserveWorld);
    } else {
      this.#detachFromParent(preserveWorld);
    }
  }

  /** Removes public membership while leaving transform parenting intact for reparenting. */
  #detachFromPublicParent() {
    if (!this.#parent) {
      return;
    }

    const parent = this.#parent;
    parent.#children = parent.#children.filter((child) => child !== this);
    this.#parent = null;
  }
}

/** Removes a finished animation from its owner without canceling other animations. */
export function detachAnimationFromOwner(animation: AnimationInterface) {
  const owner = animationOwnerMap.get(animation);
  if (!owner) {
    return;
  }
  owner.removeAnimationReference(animation);
}

/**
 * Remove an element's own inline translation and scale from its measured
 * box, recovering its untransformed layout box.
 *
 * A point `p` of the layout box renders at `origin + t + s * (p - origin)`,
 * so the layout left edge is `visual - t - origin * (1 - s)`. Translations
 * are CSS pixels, which are world units inside the camera layer. The
 * `screen` rect and edges stay as measured.
 */
function unapplyInlineTransform(
  box: ElementBox,
  element: DomElement,
  transform: string,
): ElementBox {
  const applied = parseTransformString(transform);
  const scaleX = applied.scaleX !== 0 ? applied.scaleX : 1;
  const scaleY = applied.scaleY !== 0 ? applied.scaleY : 1;
  let originX = 0;
  let originY = 0;
  if (scaleX !== 1 || scaleY !== 1) {
    [originX, originY] = parseTransformOrigin(
      window.getComputedStyle(element).transformOrigin,
    );
  }
  return Object.freeze({
    ...box,
    x: box.x - applied.x - originX * (1 - scaleX),
    y: box.y - applied.y - originY * (1 - scaleY),
    width: box.width / scaleX,
    height: box.height / scaleY,
  });
}

/** Resolves a measured-stage slot; the default denotes the final read stage. */
function stageBoxIndex(stage: FrameReadStages | null): number {
  if (stage == "READ_1") return 0;
  if (stage == "READ_2") return 1;
  if (stage == "READ_3" || stage == null) return 2;
  throw new Error(`Invalid stage: ${stage}`);
}

export class ElementObject<
  ElementType extends DomElement = HTMLElement,
> extends BaseObject {
  #element: ElementType | null = null;
  #style: Record<string, any> = {};
  #classList: string[] = [];
  #dataAttribute: Record<string, any> = {};
  #box: ElementBox = EMPTY_ELEMENT_BOX;
  #stageBoxes: [ElementBox, ElementBox, ElementBox] = [
    EMPTY_ELEMENT_BOX,
    EMPTY_ELEMENT_BOX,
    EMPTY_ELEMENT_BOX,
  ];
  #resizeObserver: ResizeObserver | null = null;
  #mutationObserver: MutationObserver | null = null;
  #state: any = {};

  state: Record<string, any>;

  transformMode: "direct" | "relative" | "origin" | "none";
  transformOrigin: BaseObject | null;

  #inputAlias: DomElement | null = null;

  constructor(engine: Engine, parent: BaseObject | null = null) {
    super(engine, parent);
    this.transformMode = "direct";
    this.transformOrigin = null;
    this.state = new Proxy(this.#state, {
      set: (target, prop, value) => {
        target[prop] = value;
        return true;
      },
    });
  }

  /**
   * The element's most recent measured box.
   *
   * Each `readDom` produces a new frozen snapshot, so a captured box never
   * changes after the fact.
   */
  get box(): ElementBox {
    return this.#box;
  }

  get style(): Record<string, any> {
    return this.#style;
  }

  set style(style: Record<string, any>) {
    this.#style = Object.assign(this.#style, style);
  }

  get classList(): string[] {
    return this.#classList;
  }

  set classList(classList: string[]) {
    this.#classList = classList;
  }

  get dataAttribute(): Record<string, any> {
    return this.#dataAttribute;
  }

  set dataAttribute(dataAttribute: Record<string, any>) {
    this.#dataAttribute = Object.assign(this.#dataAttribute, dataAttribute);
  }

  get element(): ElementType | null {
    return this.#element;
  }

  set element(element: ElementType | null | undefined) {
    if (!element) {
      return;
    }
    this.#assignElement(element);
    this.event.dom.onAssignDom?.();
  }

  /**
   * Element currently representing this object for input and focus.
   *
   * An explicit input alias takes precedence over the object's visual element.
   */
  get inputElement(): DomElement | null {
    return this.#inputAlias ?? this.#element;
  }

  /** Routes input and focus through an explicit element instead of the visual root. */
  addInputAlias(element: DomElement): void {
    if (this.#inputAlias === element) {
      return;
    }

    this.engine.input.unregisterObjectElement(this);
    this.#inputAlias = element;
    this.engine.input.registerObjectElement(this, element);
  }

  /** Removes the matching alias and restores input routing through the visual root. */
  removeInputAlias(element: DomElement): void {
    if (this.#inputAlias !== element) {
      return;
    }

    this.engine.input.unregisterObjectElement(this, element);
    this.#inputAlias = null;
    if (this.#element) {
      this.engine.input.registerObjectElement(this, this.#element);
    }
  }

  destroy(removeElement: boolean = true) {
    this.destroyDom(removeElement);
    super.destroy();
  }

  /** The box captured by the last `readDom` in `stage` (default READ_3). */
  getStageBox(stage: FrameReadStages | null = null): ElementBox {
    return this.#stageBoxes[stageBoxIndex(stage)];
  }

  /** Make `toStage` report the box captured in `fromStage`. */
  copyStageBox(fromStage: FrameReadStages, toStage: FrameReadStages): void {
    this.#stageBoxes[stageBoxIndex(toStage)] = this.getStageBox(fromStage);
  }

  /**
   * Copy a stage box's position into this object's world transform.
   * At IDLE the READ_2 box is used. Assumes the element was already read.
   */
  saveWorldPosition(stage: FrameReadStages | null = null): void {
    let currentStage = stage ?? this.global.currentStage;
    currentStage = currentStage == "IDLE" ? "READ_2" : currentStage;
    const box = this.getStageBox(currentStage as FrameReadStages);
    this.worldTransform = { x: box.x, y: box.y };
  }

  /**
   * Measure the element and return the new box snapshot.
   *
   * With `unapplyTransform`, the translation and scale of the element's own
   * inline transform are removed so the box reports its untransformed
   * layout position.
   */
  readDom(
    config: { unapplyTransform?: boolean } = {},
    stage: FrameReadStages | null = null,
  ): ElementBox {
    const currentStage = stage ?? this.global.currentStage;

    if (!["READ_1", "READ_2", "READ_3", "IDLE"].includes(currentStage)) {
      throw new Error(
        `Reading DOM during ${currentStage} is prohibited. Only READ_1, READ_2, READ_3, and IDLE are allowed.`,
      );
    }

    if (currentStage === "IDLE") {
      console.warn(`Reading DOM during IDLE stage may cause layout thrashing`);
    }

    if (!this.#element) {
      throw new Error("Element is not set");
    }

    let box = measureElementBox(this.engine.camera, this.#element, this.#box);
    const transform = this.#element.style.transform;
    if (transform && transform != "none" && config.unapplyTransform) {
      box = unapplyInlineTransform(box, this.#element, transform);
    }
    this.#box = box;

    if (["READ_1", "READ_2", "READ_3"].includes(currentStage)) {
      this.#stageBoxes[stageBoxIndex(currentStage as FrameReadStages)] = box;
    }

    return box;
  }

  /** Measures this public object subtree during a read stage, optionally adopting positions. */
  readDomRecursive(
    config: {
      unapplyTransform?: boolean;
      saveWorldPosition?: boolean;
    } = {},
  ) {
    const stage = this.global.currentStage as FrameReadStages;
    if (!["READ_1", "READ_2", "READ_3"].includes(stage)) {
      throw new Error(`Invalid stage: ${stage}`);
    }

    this.readDom(config);
    if (config.saveWorldPosition) {
      this.saveWorldPosition(stage);
    }

    for (const child of this.children) {
      if (child instanceof ElementObject) {
        child.readDomRecursive(config);
      }
    }
  }

  /** Applies authored styles, classes, and data attributes during a legal write stage. */
  writeDom() {
    const currentStage = this.global.currentStage;

    if (!["WRITE_1", "WRITE_2", "WRITE_3", "IDLE"].includes(currentStage)) {
      throw new Error(
        `Writing DOM during ${currentStage} is prohibited. Only WRITE_1, WRITE_2, WRITE_3, and IDLE are allowed.`,
      );
    }

    if (!this.#element) {
      throw new Error("Element is not set");
    }

    setDomStyle(this.#element, this.#style);

    if (this.#classList.length > 0) {
      const nextClassList = new Set(this.#classList);
      this.#element.classList.forEach((className) => {
        if (!nextClassList.has(className)) {
          this.#element!.classList.remove(className);
        }
      });
      for (const className of nextClassList) {
        this.#element.classList.add(className);
      }
    }

    for (const [key, value] of Object.entries(this.#dataAttribute)) {
      this.#element.setAttribute(`data-${key}`, value);
    }
    this.#element.setAttribute("data-engine-id", this.id);

    super.writeDom();
  }

  /** Paints this object's resolved transform, respecting an explicit style override. */
  writeTransform() {
    const currentStage = this.global.currentStage;

    if (!["WRITE_1", "WRITE_2", "WRITE_3", "IDLE"].includes(currentStage)) {
      throw new Error(
        `Writing transform during ${currentStage} is prohibited. Only WRITE_1, WRITE_2, WRITE_3, and IDLE are allowed.`,
      );
    }

    if (!this.#element) {
      throw new Error("Element is not set");
    }

    let transform = this.#resolveTransformStyle();

    // If transform is already defined in style, let it take precedence
    if (
      this.#style["transform"] != undefined &&
      this.#style["transform"] != "" &&
      transform != ""
    ) {
      transform = this.#style["transform"];
    }

    setDomStyle(this.#element, { ...this.#style, transform });
    super.writeTransform();
  }

  /**
   * Resolves CSS translation and scale in the transform mode's coordinate
   * space. Origin mode falls back to measured-layout-relative positioning.
   */
  #resolveTransformStyle(): string {
    if (
      this.transformMode !== "direct" &&
      this.transformMode !== "relative" &&
      this.transformMode !== "origin"
    ) {
      return "";
    }

    const world = this.worldTransform;
    if (this.transformMode === "direct") {
      return generateTransformString(world);
    }

    const origin =
      this.transformMode === "origin"
        ? (this.transformOrigin ?? this.parent)
        : null;
    if (!origin) {
      return generateTransformString({
        x: world.x - this.#box.x,
        y: world.y - this.#box.y,
        scaleX: world.scaleX,
        scaleY: world.scaleY,
      });
    }

    const originWorld = origin.worldTransform;
    if (originWorld.scaleX === 0 || originWorld.scaleY === 0) {
      throw new Error(
        "Cannot write origin transform relative to a zero-scale origin.",
      );
    }
    return generateTransformString({
      x: (world.x - originWorld.x) / originWorld.scaleX,
      y: (world.y - originWorld.y) / originWorld.scaleY,
      scaleX: world.scaleX / originWorld.scaleX,
      scaleY: world.scaleY / originWorld.scaleY,
    });
  }

  /** Paints transform descendants, pruning subtrees whose mode is none. */
  writeTransformRecursive() {
    const currentStage = this.global.currentStage;
    if (!["WRITE_1", "WRITE_2", "WRITE_3", "IDLE"].includes(currentStage)) {
      throw new Error(
        `Writing transform during ${currentStage} is prohibited. Only WRITE_1, WRITE_2, WRITE_3, and IDLE are allowed.`,
      );
    }

    this.writeTransform();

    for (const child of this.transformChildren) {
      if (child instanceof ElementObject && child.transformMode !== "none") {
        child.writeTransformRecursive();
      }
    }
  }

  /** Detaches observers and input routing, optionally removing the owned DOM root. */
  destroyDom(removeElement: boolean = true) {
    const element = this.#element;
    this.detachElement();
    if (removeElement) {
      element?.remove();
    }
    super.destroyDom();
  }

  /**
   * Stop observing and routing input through the currently assigned element
   * without removing framework-owned DOM.
   *
   * When `expectedElement` is supplied, a stale cleanup is ignored after a
   * newer element has already been assigned.
   */
  detachElement(expectedElement?: ElementType): boolean {
    if (expectedElement && this.#element !== expectedElement) {
      return false;
    }
    this.#resizeObserver?.disconnect();
    this.#resizeObserver = null;
    this.#mutationObserver?.disconnect();
    this.#mutationObserver = null;
    if (this.#inputAlias) {
      this.engine?.input.unregisterObjectElement(this, this.#inputAlias);
      this.#inputAlias = null;
    }
    if (this.#element) {
      this.engine?.input.unregisterObjectElement(this, this.#element);
    }
    this.#element = null;
    return true;
  }

  /** Replaces observed DOM and registers its input ownership before notifications. */
  #assignElement(element: ElementType) {
    if (this.#element) {
      this.detachElement();
    }

    this.#element = element;
    if (this.#inputAlias == null) {
      this.engine.input.registerObjectElement(this, element);
    }

    this.#resizeObserver = new ResizeObserver(() => {
      this.event.dom.onResize?.();
    });
    this.#resizeObserver.observe(element);

    this.#mutationObserver = new MutationObserver(() => {
      this.event.dom.onResize?.();
    });
  }
}
