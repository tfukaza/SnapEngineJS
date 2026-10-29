import { installInputEventServices } from "./runtime-events";
import type { GestureEventPayloadMap } from "./gesture-types";
export type {
  DragStartEventPayload,
  DragEventPayload,
  DragEndEventPayload,
  PinchStartEventPayload,
  PinchEventPayload,
  PinchEndEventPayload,
  PinchSnapshot,
  SwipeEventPayload,
} from "./gesture-types";
import type { GlobalManager } from "./global";
import { BaseObject, ElementObject } from "./object";
import type { DomElement } from "./object";
import { pointIntersectsBounds, type PointerPosition } from "./geometry";
import { pointerPositionFromScreen } from "./camera";
import { reportConsumerError } from "./errors";
import type { Engine } from "./engine";

export enum MouseButton {
  LEFT = 0,
  MIDDLE = 1,
  RIGHT = 2,
  BACK = 3,
  FORWARD = 4,
}

export enum MouseButtonMask {
  LEFT = 1,
  MIDDLE = 2,
  RIGHT = 4,
  BACK = 8,
  FORWARD = 16,
}

export interface PointerDownEventPayload {
  event: PointerEvent;
  objectId: string | null;
  position: PointerPosition;
  button: number;
  isWithinEngine: boolean;
}

export interface PointerMoveEventPayload {
  event: PointerEvent | null;
  objectId: string | null;
  position: PointerPosition;
  button: number;
}

export interface PointerUpEventPayload {
  event: PointerEvent;
  objectId: string | null;
  position: PointerPosition;
  button: number;
  canceled: boolean;
}

export interface GestureHandoffControl {
  handoffTo(objectOrId: ElementObject<DomElement> | string): void;
}

export interface MouseWheelEventPayload {
  event: WheelEvent;
  objectId: string | null;
  position: PointerPosition;
  delta: number;
}

export interface KeyDownEventPayload {
  event: KeyboardEvent;
  /** DOM-backed object associated with the element focused for this key event. */
  focusedObject: ElementObject<DomElement> | null;
}

export interface BasicInputEventPayloadMap {
  keyDown: KeyDownEventPayload;
  pointerDown: PointerDownEventPayload;
  pointerMove: PointerMoveEventPayload;
  pointerUp: PointerUpEventPayload;
  mouseWheel: MouseWheelEventPayload;
}

export interface InputEventPayloadMap
  extends BasicInputEventPayloadMap, GestureEventPayloadMap {}
export type InputEventCallbacks = {
  [Name in keyof InputEventPayloadMap]:
    ((prop: InputEventPayloadMap[Name]) => void) | null;
};

/**
 * General input event data struct for both mouse and touch pointers.
 */
export type PointerState = {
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

/** Recognizes the native rejection raised for constructed pointer streams. */
function isNotFoundError(error: unknown): boolean {
  return (
    error !== null &&
    typeof error === "object" &&
    "name" in error &&
    error.name === "NotFoundError"
  );
}

type InputEventPayload = InputEventPayloadMap[keyof InputEventPayloadMap];
type GlobalInputCallback = (prop: InputEventPayload) => void;

type GlobalCallbackRegistry = Record<
  keyof InputEventCallbacks,
  Record<string, { callback: GlobalInputCallback; engine: Engine | null }>
>;

export type InputPointer = PointerState & {
  originOwner: ElementObject<DomElement> | null;
  owner: ElementObject<DomElement> | null;
  currentOwner: ElementObject<DomElement> | null;
  captureElement: DomElement | null;
  originElement: DomElement | null;
  lastEvent: PointerEvent;
  finalizing: boolean;
  claimed: boolean;
};

/** Native pointer lifecycle observed by optional recognizers. @internal */
export type InputChange =
  | {
      type: "down" | "move" | "beforeUp" | "up" | "claim";
      pointer: InputPointer;
      canceled?: boolean;
    }
  | { type: "remove"; object: ElementObject<DomElement> }
  | { type: "reset" };

/** An explicitly installed input extension. */
export interface InputRecognizer {
  readonly name: string;
  readonly configuration: string;
  attach(input: InputControl): () => void;
}

type InstalledRecognizer = {
  configuration: string;
  references: number;
  dispose: () => void;
};

type HandoffDestination = {
  object: ElementObject<DomElement>;
  element: DomElement;
};

type FinalizePointerOptions = {
  event: PointerEvent;
  canceled: boolean;
  dispatchTerminal?: boolean;
};

const inputEventKeys: Array<keyof InputEventCallbacks> = [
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
  "swipe",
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
  #observers = new Set<(change: InputChange) => void>();
  #recognizers = new Map<string, InstalledRecognizer>();
  #pointers: Map<number, InputPointer>;
  global: GlobalManager | null;
  #globalCallbacks: GlobalCallbackRegistry;
  constructor(global: GlobalManager, engine: Engine) {
    this.global = global;
    this.#document = document;
    this.#engine = engine;
    this.#elementByObjectId = new Map();
    this.#objectByElement = new WeakMap();
    this.#pointers = new Map();
    this.#globalCallbacks = this.#createGlobalCallbackRegistry();
    installInputEventServices(this, {
      subscribe: this.#subscribeGlobalInput.bind(this),
      unsubscribe: this.#unsubscribeGlobalInput.bind(this),
      observe: this.#observePointers.bind(this),
    });
  }

  /** Installs extensions atomically; identical configurations share one instance. */
  use(...recognizers: InputRecognizer[]): () => void {
    const configurations = new Map<string, string>();
    for (const recognizer of recognizers) {
      const existing =
        configurations.get(recognizer.name) ??
        this.#recognizers.get(recognizer.name)?.configuration;
      if (existing !== undefined && existing !== recognizer.configuration) {
        throw new Error(
          `Conflicting ${recognizer.name} recognizer configuration.`,
        );
      }
      configurations.set(recognizer.name, recognizer.configuration);
    }
    const releases: Array<() => void> = [];
    try {
      for (const recognizer of recognizers) {
        let entry = this.#recognizers.get(recognizer.name);
        if (!entry) {
          entry = {
            configuration: recognizer.configuration,
            references: 0,
            dispose: recognizer.attach(this),
          };
          this.#recognizers.set(recognizer.name, entry);
        }
        entry.references++;
        const installed = entry;
        releases.push(() => {
          if (this.#recognizers.get(recognizer.name) !== installed) return;
          if (--installed.references === 0) {
            this.#recognizers.delete(recognizer.name);
            installed.dispose();
          }
        });
      }
    } catch (error) {
      for (const release of releases.reverse()) release();
      throw error;
    }
    let disposed = false;
    return () => {
      if (disposed) return;
      disposed = true;
      this.#engine.runCallback(() => {
        for (const release of releases.reverse()) release();
      }, "input");
    };
  }

  /** Acquires asset requirements, honoring a configuration already installed by the application. */
  acquire(...defaults: InputRecognizer[]): () => void {
    return this.use(
      ...defaults.map((recognizer) => {
        const installed = this.#recognizers.get(recognizer.name);
        if (!installed) return recognizer;
        return { ...recognizer, configuration: installed.configuration };
      }),
    );
  }

  /** Snapshot of currently down native contacts. @internal */
  get activePointers(): readonly InputPointer[] {
    return [...this.#pointers.values()];
  }

  /** Observes native state without subscribing through claimed global callbacks. @internal */
  #observePointers(callback: (change: InputChange) => void): () => void {
    this.#observers.add(callback);
    return () => {
      this.#observers.delete(callback);
    };
  }

  /** Publishes a stable observer snapshot while this engine remains active. */
  #notify(change: InputChange): void {
    for (const observer of [...this.#observers]) {
      if (!this.#engine.hydrated) break;
      observer(change);
    }
  }

  /** Rebinds native listeners, silently terminating gestures on the old container. */
  bindContainer(container: HTMLElement) {
    this.#finalizeAllPointers(false);
    this.#destroyListeners();
    this.#container = container;
    this.#pointers.clear();
    this.#notify({ type: "reset" });

    this.#containerController = new AbortController();
    this.#documentController = new AbortController();

    container.addEventListener(
      "pointerdown",
      (event) =>
        this.#engine.runCallback(() => this.#onPointerDown(event), "input"),
      {
        signal: this.#containerController.signal,
      },
    );
    container.addEventListener(
      "pointermove",
      (event) =>
        this.#engine.runCallback(
          () => this.#onContainerPointerMove(event),
          "input",
        ),
      {
        signal: this.#containerController.signal,
      },
    );
    container.addEventListener(
      "wheel",
      (event) => this.#engine.runCallback(() => this.#onWheel(event), "input"),
      {
        signal: this.#containerController.signal,
      },
    );
    container.addEventListener(
      "keydown",
      (event) =>
        this.#engine.runCallback(() => this.#onKeyDown(event), "input"),
      {
        signal: this.#containerController.signal,
      },
    );

    this.#document.addEventListener(
      "pointermove",
      (event) =>
        this.#engine.runCallback(
          () => this.#onDocumentPointerMove(event),
          "input",
        ),
      {
        signal: this.#documentController.signal,
      },
    );
    this.#document.addEventListener(
      "pointerup",
      (event) =>
        this.#engine.runCallback(() => this.#onPointerUp(event), "input"),
      {
        signal: this.#documentController.signal,
      },
    );
    this.#document.addEventListener(
      "pointercancel",
      (event) =>
        this.#engine.runCallback(() => this.#onPointerCancel(event), "input"),
      {
        signal: this.#documentController.signal,
      },
    );
    this.#document.addEventListener(
      "lostpointercapture",
      (event) =>
        this.#engine.runCallback(
          () => this.#onLostPointerCapture(event),
          "input",
        ),
      {
        signal: this.#documentController.signal,
      },
    );
  }

  /** Releases capture and listeners without emitting gesture completion callbacks. */
  destroy() {
    this.#notify({ type: "reset" });
    this.#finalizeAllPointers(false);
    for (const entry of this.#recognizers.values()) entry.dispose();
    this.#recognizers.clear();
    this.#observers.clear();
    this.#destroyListeners();
    this.#globalCallbacks = this.#createGlobalCallbackRegistry();
    this.#container = null;
    this.#elementByObjectId.clear();
    this.#objectByElement = new WeakMap();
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
    this.#notify({ type: "remove", object });
    for (const pointer of affectedPointers) {
      this.#finalizePointer(pointer, {
        event: pointer.lastEvent,
        canceled: true,
      });
    }
  }

  /** Suppresses global movement callbacks until this pointer's gesture ends. */
  claimPointer(pointerId: number): void {
    const pointer = this.#pointers.get(pointerId);
    if (pointer && !pointer.claimed) {
      pointer.claimed = true;
      this.#notify({ type: "claim", pointer });
    }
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
  #subscribeGlobalInput<EventName extends keyof InputEventCallbacks>(
    event: EventName,
    id: string,
    callback: (prop: InputEventPayloadMap[EventName]) => void,
    engine: Engine | null,
  ) {
    const callbacks = this.#globalCallbacks[event] as Record<
      string,
      { callback: GlobalInputCallback; engine: Engine | null }
    >;
    callbacks[id] = {
      callback: callback as GlobalInputCallback,
      engine,
    };
  }

  /** Removes the named global subscription if it is still registered. */
  #unsubscribeGlobalInput(event: keyof InputEventCallbacks, id: string) {
    delete this.#globalCallbacks[event][id];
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
  #captureOn(pointer: InputPointer, element: DomElement): void {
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
  capturePointer(pointer: InputPointer): void {
    if (pointer.captureElement) return;
    const element = pointer.originElement;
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
  resolveHandoffDestination(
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
    if (object.engine !== this.#engine || object.destroyed) {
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

  /** Transfers native capture and raw pointer ownership atomically. @internal */
  handoffPointer(
    pointer: InputPointer,
    objectOrId: ElementObject<DomElement> | string,
  ): void {
    if (pointer.finalizing || !this.hasPointer(pointer))
      throw new Error("Pointer is no longer active.");
    const destination = this.resolveHandoffDestination(objectOrId);
    if (typeof destination.element.setPointerCapture !== "function") {
      throw new Error("Handoff destination does not support pointer capture.");
    }
    this.#captureOn(pointer, destination.element);
    pointer.owner = destination.object;
    pointer.currentOwner = destination.object;
    pointer.callerObjectId = destination.object.id;
  }

  /** Whether the pointer still belongs to this input stream. @internal */
  hasPointer(pointer: InputPointer): boolean {
    return this.#pointers.get(pointer.id) === pointer;
  }

  /** Cancels a native stream with normal terminal delivery. @internal */
  cancelPointer(pointer: InputPointer): void {
    this.#finalizePointer(pointer, {
      event: pointer.lastEvent,
      canceled: true,
    });
  }

  /** Clears logical capture, then best-effort releases the browser's capture. */
  releasePointerCapture(pointer: InputPointer): void {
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
    pointer: InputPointer,
    { event, canceled, dispatchTerminal = true }: FinalizePointerOptions,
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
        this.#notify({ type: "beforeUp", pointer, canceled });
        const currentOwner =
          pointer.captureElement != null
            ? pointer.owner
            : this.#getTargetOwner(event);
        const pointerUp: PointerUpEventPayload = {
          event,
          objectId: this.#getOwnerId(currentOwner),
          position: this.coordinates(event.clientX, event.clientY),
          button: event.buttons,
          canceled,
        };
        this.#dispatchObjectEvent(currentOwner, "pointerUp", pointerUp);
        this.#dispatchGlobalEvent("pointerUp", pointerUp);

        this.#notify({ type: "up", pointer, canceled });
      }
    } finally {
      this.releasePointerCapture(pointer);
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
        canceled: true,
        dispatchTerminal,
      });
    }
  }

  #onPointerDown = (event: PointerEvent) => {
    if (!this.#isEventInsideContainer(event)) {
      return;
    }

    const position = this.coordinates(event.clientX, event.clientY);
    const owner = this.#getTargetOwner(event);
    const isWithinEngine = this.#isCoordinateWithinEngine(
      event.clientX,
      event.clientY,
    );
    const pointer: InputPointer = {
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
      originOwner: owner,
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

    const prop: PointerDownEventPayload = {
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
    if (this.hasPointer(pointer)) this.#notify({ type: "down", pointer });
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
      this.#finalizePointer(pointer, { event, canceled: true });
      return;
    }

    let currentOwner: ElementObject<DomElement> | null;
    if (pointer?.captureElement != null) {
      currentOwner = pointer.owner;
    } else {
      currentOwner = this.#getTargetOwner(event);
    }
    const position = this.coordinates(event.clientX, event.clientY);
    const prop: PointerMoveEventPayload = {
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
      this.#notify({ type: "move", pointer });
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
    this.#finalizePointer(pointer, { event, canceled: true });
  };

  /**
   * Keeps a gesture alive when framework reconciliation moves its connected
   * capture element. WebKit may clear buttons on lost-capture events, so the
   * last pointer event also determines whether recapture is still appropriate.
   */
  #recaptureMovedElement(
    pointer: InputPointer,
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
  #finishPointer(event: PointerEvent, canceled = false) {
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
      const prop: PointerUpEventPayload = {
        event,
        objectId: currentOwner?.id ?? null,
        position: this.coordinates(event.clientX, event.clientY),
        button: event.buttons,
        canceled,
      };
      this.#dispatchObjectEvent(currentOwner, "pointerUp", prop);
      this.#dispatchGlobalEvent("pointerUp", prop);
      return;
    }

    this.#finalizePointer(pointer, { event, canceled });
  }

  #onWheel = (event: WheelEvent) => {
    if (!this.#isEventInsideContainer(event)) {
      return;
    }

    const owner = this.#getTargetOwner(event);
    const prop: MouseWheelEventPayload = {
      event,
      objectId: owner?.id ?? null,
      position: this.coordinates(event.clientX, event.clientY),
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
    const prop: KeyDownEventPayload = {
      event,
      focusedObject,
    };

    this.#dispatchObjectEvent(focusedObject, "keyDown", prop);
    this.#dispatchGlobalEvent("keyDown", prop);
  };

  /** Resolves one client point using the engine's current camera transform. */
  coordinates(screenX: number, screenY: number): PointerPosition {
    return pointerPositionFromScreen(
      this.#engine?.camera ?? null,
      screenX,
      screenY,
    );
  }

  /** Routes derived events through the same object/global callback system. @internal */
  dispatchGesture<Name extends keyof GestureEventPayloadMap>(
    scope: "object" | "global",
    owner: ElementObject<DomElement> | null,
    event: Name,
    prop: InputEventPayloadMap[Name],
  ): void {
    if (scope === "object") this.#dispatchObjectEvent(owner, event, prop);
    else this.#dispatchGlobalEvent(event, prop);
  }

  /** Delivers a snapshot of the live owner's ancestor chain, stopping when the engine retires. */
  #dispatchObjectEvent<EventName extends keyof InputEventCallbacks>(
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
      if (!this.#engine.hydrated) return;
      this.#engine.runCallback(
        () => target.event.input[event]?.(prop as any),
        "input",
      );
    }
  }

  /** Delivers matching global subscriptions until the engine retires. */
  #dispatchGlobalEvent<EventName extends keyof InputEventCallbacks>(
    event: EventName,
    prop: InputEventPayloadMap[EventName],
  ) {
    const engineCallback = this.#engine.event.global[event];
    if (engineCallback) {
      this.#engine.runCallback(
        () => engineCallback.call(this.#engine, prop as never),
        "input",
      );
    }
    for (const { callback, engine } of Object.values(
      this.#globalCallbacks[event],
    )) {
      if (engine && engine !== this.#engine) {
        continue;
      }
      if (!this.#engine.hydrated) return;
      this.#engine.runCallback(() => callback(prop), "input");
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
    if (owner.destroyed || !this.global || !this.#engine) {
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

  /** Creates independent named-subscription dictionaries for every input event. */
  #createGlobalCallbackRegistry(): GlobalCallbackRegistry {
    return inputEventKeys.reduce((registry, key) => {
      registry[key] = {};
      return registry;
    }, {} as GlobalCallbackRegistry);
  }
}

/** Creates independent callback slots for an engine or object. @internal */
export function createInputCallbacks(): InputEventCallbacks {
  return Object.fromEntries(
    inputEventKeys.map((key) => [key, null]),
  ) as InputEventCallbacks;
}

export { InputControl };
