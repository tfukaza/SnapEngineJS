import type { GlobalManager } from "./global";
import { BaseObject, ElementObject } from "./object";
import type { DomElement } from "./object";
import { pointIntersectsBounds, type PointerPosition } from "./geometry";
import { pointerPositionFromScreen } from "./camera";
import { reportConsumerError } from "./errors";
import type { Engine } from "./engine";

export enum mouseButton {
  LEFT = 0,
  MIDDLE = 1,
  RIGHT = 2,
  BACK = 3,
  FORWARD = 4,
}

export enum mouseButtonBitmap {
  LEFT = 1,
  MIDDLE = 2,
  RIGHT = 4,
  BACK = 8,
  FORWARD = 16,
}

export interface pointerDownProp {
  event: PointerEvent;
  objectId: string | null;
  position: PointerPosition;
  button: number;
  isWithinEngine: boolean;
}

export interface pointerMoveProp {
  event: PointerEvent | null;
  objectId: string | null;
  position: PointerPosition;
  button: number;
}

export interface pointerUpProp {
  event: PointerEvent;
  objectId: string | null;
  position: PointerPosition;
  button: number;
  cancelled: boolean;
}

export interface GestureHandoffControl {
  handoffTo(objectOrId: ElementObject<DomElement> | string): void;
}

export interface mouseWheelProp {
  event: WheelEvent;
  objectId: string | null;
  position: PointerPosition;
  delta: number;
}

export interface keyDownProp {
  event: KeyboardEvent;
  /** DOM-backed object associated with the element focused for this key event. */
  focusedObject: ElementObject<DomElement> | null;
}

export interface dragStartProp extends GestureHandoffControl {
  objectId: string | null;
  pointerId: number;
  start: PointerPosition;
  button: number;
  isWithinEngine: boolean;
}

export interface dragProp extends GestureHandoffControl {
  objectId: string | null;
  pointerId: number;
  start: PointerPosition;
  position: PointerPosition;
  delta: PointerPosition;
  button: number;
}

export interface dragEndProp {
  event: PointerEvent;
  objectId: string | null;
  pointerId: number;
  start: PointerPosition;
  end: PointerPosition;
  button: number;
  cancelled: boolean;
}

export interface PinchSnapshot {
  pointerList: PointerPosition[];
  distance: number;
}

export interface pinchStartProp extends GestureHandoffControl {
  objectId: string | null;
  gestureID: string;
  start: PinchSnapshot;
}

export interface pinchProp extends GestureHandoffControl {
  objectId: string | null;
  gestureID: string;
  start: PinchSnapshot;
  current: PinchSnapshot;
}

export interface pinchEndProp {
  objectId: string | null;
  gestureID: string;
  start: PinchSnapshot;
  current: PinchSnapshot;
  end: PinchSnapshot;
  cancelled: boolean;
}

export interface InputEventCallback {
  keyDown: null | ((prop: keyDownProp) => void);

  pointerDown: null | ((prop: pointerDownProp) => void);
  pointerMove: null | ((prop: pointerMoveProp) => void);
  pointerUp: null | ((prop: pointerUpProp) => void);
  mouseWheel: null | ((prop: mouseWheelProp) => void);

  dragStart: null | ((prop: dragStartProp) => void);
  drag: null | ((prop: dragProp) => void);
  dragEnd: null | ((prop: dragEndProp) => void);

  pinchStart: null | ((prop: pinchStartProp) => void);
  pinch: null | ((prop: pinchProp) => void);
  pinchEnd: null | ((prop: pinchEndProp) => void);
}

/**
 * General input event data struct for both mouse and touch pointers.
 */
export type pointerData = {
  id: number; // pointer id
  callerObjectId: string | null; // ID of the object that triggered the pointer event
  timestamp: number; // Timestamp of the pointer event
  x: number; // Screen-space coordinates
  y: number;
  startX: number;
  startY: number;
  prevX: number;
  prevY: number;
  endX: number | null;
  endY: number | null;
  moveCount: number; // Number of times the pointer has moved since the last pointer down event
  button: number;
  isWithinEngine: boolean;
};

const INPUT_CONTROL_EVENT_SUBSCRIPTION_ID = "__input_control_event__";
const DRAG_START_THRESHOLD_PX = 3;

/** Recognizes the native rejection raised for constructed pointer streams. */
function isNotFoundError(error: unknown): boolean {
  return (
    error !== null &&
    typeof error === "object" &&
    "name" in error &&
    error.name === "NotFoundError"
  );
}

type InputEventPayloadMap = {
  keyDown: keyDownProp;
  pointerDown: pointerDownProp;
  pointerMove: pointerMoveProp;
  pointerUp: pointerUpProp;
  mouseWheel: mouseWheelProp;
  dragStart: dragStartProp;
  drag: dragProp;
  dragEnd: dragEndProp;
  pinchStart: pinchStartProp;
  pinch: pinchProp;
  pinchEnd: pinchEndProp;
};

type InputEventPayload = InputEventPayloadMap[keyof InputEventPayloadMap];
type GlobalInputCallback = (prop: InputEventPayload) => void;

type GlobalCallbackRegistry = Record<
  keyof InputEventCallback,
  Record<string, { callback: GlobalInputCallback; engine: Engine | null }>
>;

type TrackedPointer = pointerData & {
  dragState: "pending" | "drag";
  owner: ElementObject<DomElement> | null;
  currentOwner: ElementObject<DomElement> | null;
  captureElement: DomElement | null;
  originElement: DomElement | null;
  lastEvent: PointerEvent;
  finalizing: boolean;
  claimed: boolean;
};

interface PinchGesture {
  member: ElementObject<DomElement> | null;
  memberElement: DomElement | null;
  pointerId0: number;
  pointerId1: number;
  start: PinchSnapshot;
  current: PinchSnapshot;
}

type HandoffDestination = {
  object: ElementObject<DomElement>;
  element: DomElement;
};

type FinalizePointerOptions = {
  event: PointerEvent;
  cancelled: boolean;
  dispatchTerminal?: boolean;
};

/**
 * Configuration options for input handling.
 */
export interface InputControlConfig {
  /**
   * Maximum number of simultaneous drag gestures allowed.
   * When exceeded, the oldest drag gesture will be cancelled.
   * Set to 0 or Infinity for unlimited. Default is Infinity.
   */
  maxSimultaneousDrags: number;
}

const DEFAULT_INPUT_CONTROL_CONFIG: InputControlConfig = {
  maxSimultaneousDrags: Infinity,
};

const inputEventKeys: Array<keyof InputEventCallback> = [
  "keyDown",
  "pointerDown",
  "pointerMove",
  "pointerUp",
  "mouseWheel",
  "dragStart",
  "drag",
  "dragEnd",
  "pinchStart",
  "pinch",
  "pinchEnd",
];

/**
 * Input event manager for a single engine instance.
 *
 * Object DOM elements register ownership here. Native listeners stay centralized
 * on the engine container/document, and dispatch resolves the current owner from
 * the native event path.
 */
class InputControl {
  #container: HTMLElement | null = null;
  #containerController: AbortController | null = null;
  #document: Document;
  #documentController: AbortController | null = null;
  #elementByObjectId: Map<string, DomElement>;
  #engine: Engine;
  #objectByElement: WeakMap<DomElement, ElementObject<DomElement>>;
  #pinches: Map<string, PinchGesture>;
  #pointers: Map<number, TrackedPointer>;
  global: GlobalManager | null;
  globalCallbacks: GlobalCallbackRegistry;
  #event: InputEventCallback;
  event: InputEventCallback;

  /**
   * Configuration options for input handling.
   */
  config: InputControlConfig;

  constructor(
    global: GlobalManager,
    engine: Engine,
    config: Partial<InputControlConfig> = {},
  ) {
    this.global = global;
    this.#document = document;
    this.#engine = engine;
    this.config = { ...DEFAULT_INPUT_CONTROL_CONFIG, ...config };

    this.#elementByObjectId = new Map();
    this.#objectByElement = new WeakMap();
    this.#pinches = new Map();
    this.#pointers = new Map();

    this.globalCallbacks = this.#createGlobalCallbackRegistry();
    this.#event = this.#createInputEventCallback();
    this.event = new Proxy(this.#event, {
      set: (_target, prop, value) => {
        if (typeof prop !== "string" || !this.#isInputEventKey(prop)) {
          return true;
        }
        const event = prop as keyof InputEventCallback;
        this.#event[event] = value as any;
        if (value != null) {
          this.subscribeGlobalCursorEvent(
            event,
            INPUT_CONTROL_EVENT_SUBSCRIPTION_ID,
            (value as CallableFunction).bind(this) as any,
            this.#engine,
          );
        } else {
          this.unsubscribeGlobalCursorEvent(
            event,
            INPUT_CONTROL_EVENT_SUBSCRIPTION_ID,
          );
        }
        return true;
      },
    });
  }

  /** Rebinds native listeners, silently terminating gestures on the old container. */
  bindContainer(container: HTMLElement) {
    this.#finalizeAllPointers(false);
    this.#destroyListeners();
    this.#container = container;
    this.#pointers.clear();
    this.#pinches.clear();

    this.#containerController = new AbortController();
    this.#documentController = new AbortController();

    container.addEventListener("pointerdown", this.#onPointerDown, {
      signal: this.#containerController.signal,
    });
    container.addEventListener("pointermove", this.#onContainerPointerMove, {
      signal: this.#containerController.signal,
    });
    container.addEventListener("wheel", this.#onWheel, {
      signal: this.#containerController.signal,
    });
    container.addEventListener("keydown", this.#onKeyDown, {
      signal: this.#containerController.signal,
    });

    this.#document.addEventListener(
      "pointermove",
      this.#onDocumentPointerMove,
      {
        signal: this.#documentController.signal,
      },
    );
    this.#document.addEventListener("pointerup", this.#onPointerUp, {
      signal: this.#documentController.signal,
    });
    this.#document.addEventListener("pointercancel", this.#onPointerCancel, {
      signal: this.#documentController.signal,
    });
    this.#document.addEventListener(
      "lostpointercapture",
      this.#onLostPointerCapture,
      {
        signal: this.#documentController.signal,
      },
    );
  }

  /** Releases capture and listeners without emitting gesture completion callbacks. */
  destroy() {
    this.#finalizeAllPointers(false); // Cancel all ongoing gestures
    this.#destroyListeners();
    this.globalCallbacks = this.#createGlobalCallbackRegistry();
    this.#container = null;
    this.#elementByObjectId.clear();
    this.#objectByElement = new WeakMap();
    this.#pinches.clear();
    this.#pointers.clear();
  }

  /**
   * Register an object so it can be tracked for input events.
   * @param object - The ElementObject to register.
   * @param element - The DOM element to associate with the object.
   */
  registerObjectElement(
    object: ElementObject<DomElement>,
    element: DomElement,
  ) {
    this.unregisterObjectElement(object);
    this.#objectByElement.set(element, object);
    this.#elementByObjectId.set(object.id, element);
  }

  /**
   * Unregister an object so it no longer receives input events
   * tracked by SnapEngine.
   * @param object - The ElementObject to unregister.
   * @param element - The DOM element to disassociate from the object.
   *                  Required if the element is not the same as the one
   *                  stored in object.element.
   */
  unregisterObjectElement(
    object: ElementObject<DomElement>,
    element?: DomElement,
  ) {
    const registeredElement =
      element ?? this.#elementByObjectId.get(object.id) ?? null;
    if (
      registeredElement &&
      this.#objectByElement.get(registeredElement) === object
    ) {
      this.#objectByElement.delete(registeredElement);
    }

    if (
      !element ||
      this.#elementByObjectId.get(object.id) === registeredElement
    ) {
      this.#elementByObjectId.delete(object.id);
    }

    const affectedPointers = new Set(
      [...this.#pointers.values()].filter(
        (pointer) =>
          pointer.owner === object ||
          pointer.currentOwner === object ||
          pointer.captureElement === registeredElement,
      ),
    );
    for (const gesture of this.#pinches.values()) {
      if (gesture.member !== object) continue;
      const pointer0 = this.#pointers.get(gesture.pointerId0);
      const pointer1 = this.#pointers.get(gesture.pointerId1);
      if (pointer0) affectedPointers.add(pointer0);
      if (pointer1) affectedPointers.add(pointer1);
    }
    for (const pointer of affectedPointers) {
      this.#finalizePointer(pointer, {
        event: pointer.lastEvent,
        cancelled: true,
      });
    }
  }

  /** Suppresses global movement callbacks until this pointer's gesture ends. */
  claimPointer(pointerId: number): void {
    const pointer = this.#pointers.get(pointerId);
    if (pointer) pointer.claimed = true;
  }

  /** Releases a claim early (rarely needed — claims auto-release on gesture end). */
  releasePointerClaim(pointerId: number): void {
    const pointer = this.#pointers.get(pointerId);
    if (pointer) pointer.claimed = false;
  }

  /** Reports whether a live pointer reserves its stream for object listeners. */
  #isPointerClaimed(pointerId: number | undefined): boolean {
    if (pointerId === undefined) return false;
    return this.#pointers.get(pointerId)?.claimed === true;
  }

  /** Reports whether any object gesture currently blocks global wheel input. */
  #hasClaimedPointer(): boolean {
    for (const pointer of this.#pointers.values()) {
      if (pointer.claimed) return true;
    }
    return false;
  }

  /** Replaces the named global subscription, optionally scoped to one engine. */
  subscribeGlobalCursorEvent<EventName extends keyof InputEventCallback>(
    event: EventName,
    id: string,
    callback: (prop: InputEventPayloadMap[EventName]) => void,
    engine: Engine | null,
  ) {
    const callbacks = this.globalCallbacks[event] as Record<
      string,
      { callback: GlobalInputCallback; engine: Engine | null }
    >;
    callbacks[id] = {
      callback: callback as GlobalInputCallback,
      engine,
    };
  }

  /** Removes the named global subscription if it is still registered. */
  unsubscribeGlobalCursorEvent(event: keyof InputEventCallback, id: string) {
    delete this.globalCallbacks[event][id];
  }

  /** Detaches the current container and document listener sets together. */
  #destroyListeners() {
    this.#containerController?.abort();
    this.#documentController?.abort();
    this.#containerController = null;
    this.#documentController = null;
  }

  /**
   * Transfers native capture before publishing its new owner. Constructed
   * streams retain logical capture when the browser rejects their pointer ID.
   */
  #captureOn(pointer: TrackedPointer, element: DomElement): void {
    if (
      pointer.captureElement === element &&
      typeof element.hasPointerCapture === "function" &&
      element.hasPointerCapture(pointer.id)
    ) {
      return;
    }
    try {
      element.setPointerCapture(pointer.id);
    } catch (error) {
      if (pointer.lastEvent.isTrusted !== false || !isNotFoundError(error)) {
        throw error;
      }
      // Constructed events have no active browser pointer, but their logical
      // stream must still retain ownership across later synthetic events.
    }
    pointer.captureElement = element;
  }

  /**
   * Captures a connected element, reporting rejected native capture without
   * preventing gesture activation.
   */
  #capturePointer(pointer: TrackedPointer, element: DomElement | null): void {
    if (
      !element?.isConnected ||
      typeof element.setPointerCapture !== "function"
    ) {
      return;
    }
    try {
      this.#captureOn(pointer, element);
    } catch (error) {
      reportConsumerError(error);
    }
  }

  /**
   * Resolves a live same-engine object with a connected registered input
   * element. Invalid destinations throw before changing gesture ownership.
   */
  #resolveHandoffDestination(
    objectOrId: ElementObject<DomElement> | string,
  ): HandoffDestination {
    const object =
      typeof objectOrId === "string"
        ? this.global?.getEngineObjectTable(this.#engine)?.[objectOrId]
        : objectOrId;
    if (!(object instanceof ElementObject)) {
      throw new Error(
        `InputControl.handoffTo: destination must resolve to an ElementObject in this engine.`,
      );
    }
    if (object.engine !== this.#engine || object.isDeleteRequested) {
      throw new Error(
        `InputControl.handoffTo: destination ${object.id} is not live in this engine.`,
      );
    }
    const element = this.#elementByObjectId.get(object.id) ?? null;
    if (
      !element ||
      this.#objectByElement.get(element) !== object ||
      !element.isConnected
    ) {
      throw new Error(
        `InputControl.handoffTo: destination ${object.id} has no connected input element.`,
      );
    }
    return { object, element };
  }

  /** Transfers drag delivery only after the destination accepts pointer capture. */
  #handoffDrag(
    pointerId: number,
    objectOrId: ElementObject<DomElement> | string,
  ): void {
    const pointer = this.#pointers.get(pointerId);
    if (!pointer || pointer.finalizing || pointer.dragState !== "drag") {
      throw new Error(
        `InputControl.handoffTo: drag gesture ${pointerId} is no longer active.`,
      );
    }
    const destination = this.#resolveHandoffDestination(objectOrId);
    if (typeof destination.element.setPointerCapture !== "function") {
      throw new Error(
        `InputControl.handoffTo: destination ${destination.object.id} does not support pointer capture.`,
      );
    }
    // A rejected transfer leaves the original owner and capture intact so the
    // consumer can recover without losing the active gesture.
    this.#captureOn(pointer, destination.element);
    pointer.owner = destination.object;
    pointer.currentOwner = destination.object;
    pointer.callerObjectId = destination.object.id;
  }

  /** Changes pinch delivery while preserving both pointers' origin captures. */
  #handoffPinch(
    gestureKey: string,
    objectOrId: ElementObject<DomElement> | string,
  ): void {
    const gesture = this.#pinches.get(gestureKey);
    if (!gesture) {
      throw new Error(
        `InputControl.handoffTo: pinch gesture ${gestureKey} is no longer active.`,
      );
    }
    const pointer0 = this.#pointers.get(gesture.pointerId0);
    const pointer1 = this.#pointers.get(gesture.pointerId1);
    if (!pointer0 || !pointer1 || pointer0.finalizing || pointer1.finalizing) {
      throw new Error(
        `InputControl.handoffTo: pinch gesture ${gestureKey} is no longer active.`,
      );
    }

    const destination = this.#resolveHandoffDestination(objectOrId);
    gesture.member = destination.object;
    gesture.memberElement = destination.element;
  }

  /** Clears logical capture, then best-effort releases the browser's capture. */
  #releasePointerCapture(pointer: TrackedPointer): void {
    const element = pointer.captureElement;
    pointer.captureElement = null;
    if (!element || typeof element.releasePointerCapture !== "function") {
      return;
    }
    try {
      if (
        typeof element.hasPointerCapture !== "function" ||
        element.hasPointerCapture(pointer.id)
      ) {
        element.releasePointerCapture(pointer.id);
      }
    } catch {
      // Release is best-effort after DOM removal or implicit browser release.
    }
  }

  /**
   * Finalizes a pointer once, emitting terminal input unless teardown suppresses
   * it. Pinch state, capture, and claims are always released after callbacks.
   */
  #finalizePointer(
    pointer: TrackedPointer,
    { event, cancelled, dispatchTerminal = true }: FinalizePointerOptions,
  ): void {
    if (pointer.finalizing || this.#pointers.get(pointer.id) !== pointer) {
      return;
    }
    pointer.finalizing = true;
    pointer.lastEvent = event;
    pointer.endX = event.clientX;
    pointer.endY = event.clientY;

    try {
      if (dispatchTerminal) {
        const currentOwner =
          pointer.captureElement != null
            ? pointer.owner
            : this.#getTargetOwner(event);
        const pointerUp: pointerUpProp = {
          event,
          objectId: this.#getOwnerId(currentOwner),
          position: this.#getCoordinates(event.clientX, event.clientY),
          button: event.buttons,
          cancelled,
        };
        this.#dispatchObjectEvent(currentOwner, "pointerUp", pointerUp);
        this.#dispatchGlobalEvent("pointerUp", pointerUp);

        if (
          pointer.dragState === "drag" ||
          this.#isPastDragStartThreshold(pointer)
        ) {
          this.#fireDragEnd(pointer, pointer.button, event, cancelled);
        }
      }
    } finally {
      this.#endPinchGesturesForPointer(pointer.id, cancelled, dispatchTerminal);
      this.#releasePointerCapture(pointer);
      this.#pointers.delete(pointer.id);
    }
  }

  /**
   * Finalize all active pointers.
   * @param dispatchTerminal - Whether to dispatch pointer up events.
   */
  #finalizeAllPointers(dispatchTerminal: boolean): void {
    for (const pointer of [...this.#pointers.values()]) {
      this.#finalizePointer(pointer, {
        event: pointer.lastEvent,
        cancelled: true,
        dispatchTerminal,
      });
    }
  }

  /** Counts activated drags; pending pointers do not consume the drag limit. */
  #getActiveDragCount(): number {
    return [...this.#pointers.values()].filter(
      (pointer) => pointer.dragState === "drag",
    ).length;
  }

  /** Returns activated drags from oldest pointer-down time to newest. */
  #getActiveDragsSortedByTime(): TrackedPointer[] {
    return [...this.#pointers.values()]
      .filter((pointer) => pointer.dragState === "drag")
      .sort((a, b) => a.timestamp - b.timestamp);
  }

  /** Cancels the oldest activated drag while preserving its terminal callbacks. */
  #cancelOldestDrag(): void {
    const drags = this.#getActiveDragsSortedByTime();
    if (drags.length === 0) return;

    const oldest = drags[0];
    this.#finalizePointer(oldest, {
      event: oldest.lastEvent,
      cancelled: true,
    });
  }

  /** Cancels oldest drags until the configured active-gesture limit is met. */
  #enforceMaxDragLimit(): void {
    const maxDrags = this.config.maxSimultaneousDrags;
    if (maxDrags <= 0 || maxDrags === Infinity) return;

    while (this.#getActiveDragCount() > maxDrags) {
      this.#cancelOldestDrag();
    }
  }

  #onPointerDown = (event: PointerEvent) => {
    if (!this.#isEventInsideContainer(event)) {
      return;
    }

    const position = this.#getCoordinates(event.clientX, event.clientY);
    const owner = this.#getTargetOwner(event);
    const isWithinEngine = this.#isCoordinateWithinEngine(
      event.clientX,
      event.clientY,
    );
    const pointer: TrackedPointer = {
      id: event.pointerId,
      callerObjectId: owner?.id ?? null,
      timestamp: event.timeStamp,
      x: event.clientX,
      y: event.clientY,
      startX: event.clientX,
      startY: event.clientY,
      prevX: event.clientX,
      prevY: event.clientY,
      endX: null,
      endY: null,
      moveCount: 0,
      button: event.buttons,
      isWithinEngine,
      dragState: "pending",
      owner,
      currentOwner: owner,
      captureElement: null,
      originElement: owner
        ? (this.#elementByObjectId.get(owner.id) ?? null)
        : null,
      lastEvent: event,
      finalizing: false,
      claimed: false,
    };
    this.#pointers.set(event.pointerId, pointer);

    const prop: pointerDownProp = {
      event,
      objectId: owner?.id ?? null,
      position,
      button: event.buttons,
      isWithinEngine,
    };

    this.#dispatchObjectEvent(owner, "pointerDown", prop);
    if (this.#pointers.get(event.pointerId) !== pointer) return;
    // An owner's pointerDown handler may have claimed the pointer just above.
    if (!this.#isPointerClaimed(event.pointerId)) {
      this.#dispatchGlobalEvent("pointerDown", prop);
    }
  };

  #onContainerPointerMove = (event: PointerEvent) => {
    this.#handlePointerMove(event);
  };

  #onDocumentPointerMove = (event: PointerEvent) => {
    if (this.#isEventInsideContainer(event)) {
      return;
    }
    if (!this.#pointers.has(event.pointerId)) {
      return;
    }
    this.#handlePointerMove(event);
  };

  /** Routes native movement, then advances live drag and pinch gestures. */
  #handlePointerMove(event: PointerEvent) {
    const pointer = this.#pointers.get(event.pointerId) ?? null;
    const isInsideContainer = this.#isEventInsideContainer(event);
    if (!pointer && !isInsideContainer) {
      return;
    }

    const ownerElement = pointer?.owner
      ? this.#elementByObjectId.get(pointer.owner.id)
      : null;
    if (
      pointer &&
      ((pointer.captureElement && !pointer.captureElement.isConnected) ||
        (ownerElement && !ownerElement.isConnected))
    ) {
      this.#finalizePointer(pointer, { event, cancelled: true });
      return;
    }

    let currentOwner: ElementObject<DomElement> | null;
    if (pointer?.captureElement != null) {
      currentOwner = pointer.owner;
    } else {
      currentOwner = this.#getTargetOwner(event);
    }
    const position = this.#getCoordinates(event.clientX, event.clientY);
    const prop: pointerMoveProp = {
      event,
      objectId: currentOwner?.id ?? null,
      position,
      button: event.buttons,
    };

    this.#dispatchObjectEvent(currentOwner, "pointerMove", prop);
    if (pointer && this.#pointers.get(event.pointerId) !== pointer) return;
    if (!this.#isPointerClaimed(event.pointerId)) {
      this.#dispatchGlobalEvent("pointerMove", prop);
    }

    if (pointer) {
      Object.assign(pointer, {
        prevX: pointer.x,
        prevY: pointer.y,
        x: event.clientX,
        y: event.clientY,
        currentOwner,
        lastEvent: event,
      });
      pointer.moveCount++;
      this.#handleDrag(pointer);
      this.#handlePinchGestures();
    }
  }

  #onPointerUp = (event: PointerEvent) => {
    this.#finishPointer(event);
  };

  #onPointerCancel = (event: PointerEvent) => {
    this.#finishPointer(event, true);
  };

  #onLostPointerCapture = (event: PointerEvent) => {
    const pointer = this.#pointers.get(event.pointerId) ?? null;
    const captureElement = pointer?.captureElement ?? null;
    if (
      !pointer ||
      pointer.finalizing ||
      !captureElement ||
      event.target !== captureElement
    ) {
      return;
    }
    if (this.#recaptureMovedElement(pointer, captureElement, event)) return;
    this.#finalizePointer(pointer, { event, cancelled: true });
  };

  /**
   * Keeps a gesture alive when framework reconciliation moves its connected
   * capture element. WebKit may clear buttons on lost-capture events, so the
   * last pointer event also determines whether recapture is still appropriate.
   */
  #recaptureMovedElement(
    pointer: TrackedPointer,
    captureElement: DomElement,
    event: PointerEvent,
  ): boolean {
    const pointerWasDown =
      pointer.lastEvent.buttons !== 0 || event.buttons !== 0;
    if (pointerWasDown && captureElement.isConnected) {
      try {
        this.#captureOn(pointer, captureElement);
        return true;
      } catch (error) {
        reportConsumerError(error);
      }
    }
    return false;
  }

  /** Completes tracked gestures or reports a standalone release inside the engine. */
  #finishPointer(event: PointerEvent, cancelled = false) {
    const pointer = this.#pointers.get(event.pointerId) ?? null;
    const isInsideContainer = this.#isEventInsideContainer(event);
    if (!pointer && !isInsideContainer) {
      return;
    }

    // If pointer was lost, treat as normal pointer up
    if (!pointer) {
      const currentOwner = isInsideContainer
        ? this.#getTargetOwner(event)
        : null;
      const prop: pointerUpProp = {
        event,
        objectId: currentOwner?.id ?? null,
        position: this.#getCoordinates(event.clientX, event.clientY),
        button: event.buttons,
        cancelled,
      };
      this.#dispatchObjectEvent(currentOwner, "pointerUp", prop);
      this.#dispatchGlobalEvent("pointerUp", prop);
      return;
    }

    this.#finalizePointer(pointer, { event, cancelled });
  }

  #onWheel = (event: WheelEvent) => {
    if (!this.#isEventInsideContainer(event)) {
      return;
    }

    const owner = this.#getTargetOwner(event);
    const prop: mouseWheelProp = {
      event,
      objectId: owner?.id ?? null,
      position: this.#getCoordinates(event.clientX, event.clientY),
      delta: event.deltaY,
    };

    this.#dispatchObjectEvent(owner, "mouseWheel", prop);
    // Wheel has no pointer identity; block it globally while any gesture holds
    // a claim (e.g. no camera wheel-pan mid node-drag).
    if (!this.#hasClaimedPointer()) {
      this.#dispatchGlobalEvent("mouseWheel", prop);
    }
  };

  #onKeyDown = (event: KeyboardEvent) => {
    if (!this.#isEventInsideContainer(event)) {
      return;
    }

    const focusedObject = this.#getTargetOwner(event);
    const prop: keyDownProp = {
      event,
      focusedObject,
    };

    this.#dispatchObjectEvent(focusedObject, "keyDown", prop);
    this.#dispatchGlobalEvent("keyDown", prop);
  };

  /** Resolves one client point using the engine's current camera transform. */
  #getCoordinates(screenX: number, screenY: number): PointerPosition {
    return pointerPositionFromScreen(
      this.#engine?.camera ?? null,
      screenX,
      screenY,
    );
  }

  /** Activates a threshold-crossing pointer, then delivers its current drag. */
  #handleDrag(pointer: TrackedPointer) {
    if (pointer.dragState === "pending") {
      if (!this.#isPastDragStartThreshold(pointer)) {
        return;
      }
      this.#startDragGesture(pointer);
      if (this.#pointers.get(pointer.id) !== pointer) {
        return;
      }
    }

    if (pointer.dragState !== "drag") {
      return;
    }

    this.#fireDrag(pointer);
  }

  /** Tests movement in screen pixels, independent of camera zoom. */
  #isPastDragStartThreshold(pointer: pointerData) {
    return (
      Math.hypot(pointer.x - pointer.startX, pointer.y - pointer.startY) >=
      DRAG_START_THRESHOLD_PX
    );
  }

  /** Acquires capture and enforces concurrency before notifying drag listeners. */
  #startDragGesture(pointer: TrackedPointer) {
    pointer.dragState = "drag";
    const ownerElement = pointer.owner
      ? (this.#elementByObjectId.get(pointer.owner.id) ?? null)
      : null;
    this.#capturePointer(pointer, ownerElement);
    this.#enforceMaxDragLimit();
    if (this.#pointers.get(pointer.id) !== pointer) {
      return;
    }

    const prop: dragStartProp = {
      objectId: this.#getOwnerId(pointer.owner),
      pointerId: pointer.id,
      start: this.#getCoordinates(pointer.startX, pointer.startY),
      button: pointer.button,
      isWithinEngine: pointer.isWithinEngine,
      handoffTo: (objectOrId) => this.#handoffDrag(pointer.id, objectOrId),
    };

    this.#dispatchObjectEvent(pointer.owner, "dragStart", prop);
    if (this.#pointers.get(pointer.id) !== pointer) return;
    if (!pointer.claimed) {
      this.#dispatchGlobalEvent("dragStart", prop);
    }
  }

  /** Delivers cumulative movement in world, camera, and screen coordinates. */
  #fireDrag(pointer: TrackedPointer) {
    const start = this.#getCoordinates(pointer.startX, pointer.startY);
    const position = this.#getCoordinates(pointer.x, pointer.y);
    const prop: dragProp = {
      objectId: this.#getOwnerId(pointer.owner),
      pointerId: pointer.id,
      start,
      position,
      delta: {
        x: position.x - start.x,
        y: position.y - start.y,
        camera: {
          x: position.camera.x - start.camera.x,
          y: position.camera.y - start.camera.y,
        },
        screen: {
          x: position.screen.x - start.screen.x,
          y: position.screen.y - start.screen.y,
        },
      },
      button: pointer.button,
      handoffTo: (objectOrId) => this.#handoffDrag(pointer.id, objectOrId),
    };

    this.#dispatchObjectEvent(pointer.owner, "drag", prop);
    if (this.#pointers.get(pointer.id) !== pointer) return;
    if (!pointer.claimed) {
      this.#dispatchGlobalEvent("drag", prop);
    }
  }

  /** Emits terminal drag callbacks even when a pointer has claimed its stream. */
  #fireDragEnd(
    pointer: TrackedPointer,
    button: number,
    event: PointerEvent,
    cancelled: boolean,
  ) {
    const prop: dragEndProp = {
      event,
      objectId: this.#getOwnerId(pointer.owner),
      pointerId: pointer.id,
      start: this.#getCoordinates(pointer.startX, pointer.startY),
      end: this.#getCoordinates(
        pointer.endX ?? pointer.x,
        pointer.endY ?? pointer.y,
      ),
      button,
      cancelled,
    };

    this.#dispatchObjectEvent(pointer.owner, "dragEnd", prop);
    this.#dispatchGlobalEvent("dragEnd", prop);
  }

  /** Advances adjacent pointer pairs in pointer-down order. */
  #handlePinchGestures() {
    const pointerList = [...this.#pointers.values()];
    if (pointerList.length < 2) return;

    pointerList.sort((a, b) => a.timestamp - b.timestamp);

    for (let i = 0; i < pointerList.length - 1; i++) {
      const pointer0 = pointerList[i];
      const pointer1 = pointerList[i + 1];
      const gestureKey = `${pointer0.id}-${pointer1.id}`;

      const current: PinchSnapshot = {
        pointerList: [
          this.#getCoordinates(pointer0.x, pointer0.y),
          this.#getCoordinates(pointer1.x, pointer1.y),
        ],
        distance: Math.hypot(pointer0.x - pointer1.x, pointer0.y - pointer1.y),
      };

      let gesture = this.#pinches.get(gestureKey);
      if (!gesture) {
        const startedGesture = this.#startPinchGesture(
          gestureKey,
          pointer0,
          pointer1,
          current,
        );
        if (!startedGesture) continue;
        gesture = startedGesture;
      }

      if (gesture.memberElement && !gesture.memberElement.isConnected) {
        this.#cancelPinchPointers(gesture);
        continue;
      }

      gesture.current = current;

      const prop: pinchProp = {
        objectId: this.#getOwnerId(gesture.member),
        gestureID: gestureKey,
        start: gesture.start,
        current: gesture.current,
        handoffTo: (objectOrId) => this.#handoffPinch(gestureKey, objectOrId),
      };
      this.#dispatchObjectEvent(gesture.member, "pinch", prop);
      if (this.#pinches.get(gestureKey) !== gesture) {
        continue;
      }
      // A pinch involving a claimed pointer is suppressed globally; pinchEnd
      // still delivers (end events always do) so engaged listeners clean up.
      if (
        !this.#isPointerClaimed(gesture.pointerId0) &&
        !this.#isPointerClaimed(gesture.pointerId1)
      ) {
        this.#dispatchGlobalEvent("pinch", prop);
      }
    }
  }

  /**
   * Captures both origin elements and announces a pair's initial geometry.
   * Object callbacks may end or hand off the gesture before global delivery.
   */
  #startPinchGesture(
    gestureKey: string,
    pointer0: TrackedPointer,
    pointer1: TrackedPointer,
    current: PinchSnapshot,
  ): PinchGesture | null {
    this.#capturePointer(pointer0, pointer0.originElement);
    this.#capturePointer(pointer1, pointer1.originElement);
    const start: PinchSnapshot = {
      pointerList: [
        this.#getCoordinates(pointer0.startX, pointer0.startY),
        this.#getCoordinates(pointer1.startX, pointer1.startY),
      ],
      distance: Math.hypot(
        pointer0.startX - pointer1.startX,
        pointer0.startY - pointer1.startY,
      ),
    };
    const gesture: PinchGesture = {
      member: pointer0.owner,
      memberElement: pointer0.owner
        ? (this.#elementByObjectId.get(pointer0.owner.id) ?? null)
        : null,
      pointerId0: pointer0.id,
      pointerId1: pointer1.id,
      start,
      current,
    };
    this.#pinches.set(gestureKey, gesture);

    const prop: pinchStartProp = {
      objectId: this.#getOwnerId(gesture.member),
      gestureID: gestureKey,
      start,
      handoffTo: (objectOrId) => this.#handoffPinch(gestureKey, objectOrId),
    };
    this.#dispatchObjectEvent(gesture.member, "pinchStart", prop);
    if (this.#pinches.get(gestureKey) !== gesture) return null;
    if (
      !this.#isPointerClaimed(gesture.pointerId0) &&
      !this.#isPointerClaimed(gesture.pointerId1)
    ) {
      this.#dispatchGlobalEvent("pinchStart", prop);
    }
    return gesture;
  }

  /** Cancels both active pointers when their shared pinch recipient disappears. */
  #cancelPinchPointers(gesture: PinchGesture): void {
    for (const pointerId of [gesture.pointerId0, gesture.pointerId1]) {
      const pointer = this.#pointers.get(pointerId);
      if (!pointer) continue;
      this.#finalizePointer(pointer, {
        event: pointer.lastEvent,
        cancelled: true,
      });
    }
  }

  /** Ends every pair containing a pointer, retaining terminal callback delivery. */
  #endPinchGesturesForPointer(
    pointerId: number,
    cancelled: boolean,
    dispatchTerminal = true,
  ) {
    for (const [gestureKey, gesture] of [...this.#pinches.entries()]) {
      if (
        gesture.pointerId0 !== pointerId &&
        gesture.pointerId1 !== pointerId
      ) {
        continue;
      }

      const prop: pinchEndProp = {
        objectId: this.#getOwnerId(gesture.member),
        gestureID: gestureKey,
        start: gesture.start,
        current: gesture.current,
        end: gesture.current,
        cancelled,
      };
      try {
        if (dispatchTerminal) {
          this.#dispatchObjectEvent(gesture.member, "pinchEnd", prop);
          this.#dispatchGlobalEvent("pinchEnd", prop);
        }
      } finally {
        this.#pinches.delete(gestureKey);
      }
    }
  }

  /** Delivers a snapshot of the live owner's ancestor chain, isolating callback errors. */
  #dispatchObjectEvent<EventName extends keyof InputEventCallback>(
    owner: ElementObject<DomElement> | null,
    event: EventName,
    prop: InputEventPayloadMap[EventName],
  ) {
    if (!owner || !this.#isObjectRegistered(owner)) {
      return;
    }

    const path: BaseObject[] = [];
    let current: BaseObject | null = owner;
    while (current) {
      path.push(current);
      current = current.parent;
    }
    for (const target of path) {
      if (!this.#isObjectRegistered(target)) continue;
      try {
        target.event.input[event]?.(prop as any);
      } catch (error) {
        // Errors are isolated per target so later ancestors, global listeners,
        // and pointer-lifecycle cleanup still run.
        reportConsumerError(error);
      }
    }
  }

  /** Delivers matching global subscriptions without starving later callbacks on error. */
  #dispatchGlobalEvent<EventName extends keyof InputEventCallback>(
    event: EventName,
    prop: InputEventPayloadMap[EventName],
  ) {
    for (const { callback, engine } of Object.values(
      this.globalCallbacks[event],
    )) {
      if (engine && engine !== this.#engine) {
        continue;
      }
      try {
        callback(prop);
      } catch (error) {
        // Per listener: one throwing subscriber must not starve the ones
        // registered after it (hover cursor, camera control, selection).
        reportConsumerError(error);
      }
    }
  }

  /** Finds the nearest registered element owner along the event's composed path. */
  #getTargetOwner(event: Event): ElementObject<DomElement> | null {
    const ElementConstructor = this.#document.defaultView?.Element;
    if (!ElementConstructor) return null;
    for (const target of this.#getEventPath(event)) {
      if (!(target instanceof ElementConstructor)) {
        continue;
      }
      const owner = this.#objectByElement.get(target as DomElement);
      if (owner && this.#isObjectRegistered(owner)) {
        return owner;
      }
    }
    return null;
  }

  /** Returns the native composed path, or its light-DOM ancestor equivalent. */
  #getEventPath(event: Event): EventTarget[] {
    if (typeof event.composedPath === "function") {
      return event.composedPath();
    }

    const path: EventTarget[] = [];
    let node = event.target;
    while (node) {
      path.push(node);
      node = (node as Node).parentNode;
    }
    return path;
  }

  /** Resolves an ID only while the owner remains live in this engine. */
  #getOwnerId(owner: ElementObject<DomElement> | null) {
    if (!owner || !this.#isObjectRegistered(owner)) {
      return null;
    }
    return owner.id;
  }

  /** Tests current registration, including teardown that removed the whole engine. */
  #isObjectRegistered(owner: BaseObject) {
    if (owner.isDeleteRequested || !this.global || !this.#engine) {
      return false;
    }

    try {
      const objectTable = this.global.getEngineObjectTable(this.#engine);
      return objectTable[owner.id] === owner;
    } catch {
      // The engine may already have been unregistered during teardown.
      return false;
    }
  }

  /** Tests client coordinates against the engine's last measured viewport bounds. */
  #isCoordinateWithinEngine(screenX: number, screenY: number) {
    const rect = this.#engine?.containerBounds;
    if (rect == null) {
      return true;
    }
    return pointIntersectsBounds(
      screenX,
      screenY,
      rect.left,
      rect.top,
      rect.right,
      rect.bottom,
    );
  }

  /** Checks DOM ancestry rather than geometry, including composed shadow-DOM paths. */
  #isEventInsideContainer(event: Event) {
    if (!this.#container) {
      return false;
    }
    if (this.#getEventPath(event).includes(this.#container)) {
      return true;
    }
    return (
      event.target instanceof Node && this.#container.contains(event.target)
    );
  }

  /** Creates an independent dictionary for the controller's global event facade. */
  #createInputEventCallback(): InputEventCallback {
    return {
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
  }

  /** Creates independent named-subscription dictionaries for every input event. */
  #createGlobalCallbackRegistry(): GlobalCallbackRegistry {
    return inputEventKeys.reduce((registry, key) => {
      registry[key] = {};
      return registry;
    }, {} as GlobalCallbackRegistry);
  }

  /** Narrows proxy property names to the supported input-event vocabulary. */
  #isInputEventKey(key: string): key is keyof InputEventCallback {
    return inputEventKeys.includes(key as keyof InputEventCallback);
  }
}

export { InputControl };
