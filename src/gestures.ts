import { inputEventServices } from "./runtime-events";
import type { ElementObject, DomElement } from "./object";
import type { PointerPosition } from "./geometry";
import type {
  InputControl,
  InputRecognizer,
  InputChange,
  InputPointer,
  InputEventPayloadMap,
} from "./input";
import type {
  GestureEventPayloadMap,
  PinchSnapshot,
  SwipeEventPayload,
} from "./gesture-types";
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

export interface DragConfig {
  /** Screen-pixel distance before capture and dragStart. Default 3. */
  threshold?: number;
  /** Oldest active pointer is canceled above this limit; 0 means unlimited. */
  maxSimultaneousDrags?: number;
}

export interface SwipeConfig {
  fingers?: readonly (1 | 3)[];
  minDistance?: number;
  maxDuration?: number;
  joinWindow?: number;
}

type DragOptions = Required<DragConfig>;
type SwipeOptions = Required<SwipeConfig>;
type RecognizerOptions = {
  drag: DragOptions;
  pinch: Record<string, never>;
  swipe: SwipeOptions;
};
type RecognizerName = keyof RecognizerOptions;
type Scope = "object" | "global";
type Owner = ElementObject<DomElement> | null;

type PinchSession = {
  owner: Owner;
  start: PinchSnapshot;
  current: PinchSnapshot;
  id: string;
};

type ContactGroup = {
  key: string;
  scope: Scope;
  owner: Owner;
  contacts: Map<number, InputPointer>;
  active: Set<number>;
  captured: Set<InputPointer>;
  drag: InputPointer | null;
  pinch: PinchSession | null;
  blocked: boolean;
  releasing: boolean;
  alive: boolean;
  enabled: Set<RecognizerName>;
};

const runtimes = new WeakMap<InputControl, GestureRecognition>();

/** Rejects invalid thresholds before any recognizer is attached. */
function checkNumber(
  value: number,
  name: string,
  allowInfinity = false,
): number {
  if (
    value < 0 ||
    (!Number.isFinite(value) && !(allowInfinity && value === Infinity))
  ) {
    throw new Error(
      `${name} must be a nonnegative ${allowInfinity ? "number" : "finite number"}.`,
    );
  }
  return value;
}

/** Creates a descriptor without attaching listeners or importing gestures into Core. */
function recognizer<Name extends RecognizerName>(
  name: Name,
  options: RecognizerOptions[Name],
): InputRecognizer {
  return {
    name,
    configuration: JSON.stringify(options),
    attach(input) {
      let runtime = runtimes.get(input);
      if (!runtime) {
        runtime = new GestureRecognition(input);
        runtimes.set(input, runtime);
      }
      return runtime.install(name, options);
    },
  };
}

/** Recognizes mouse, pen, and single-touch drags in screen pixels. */
export function drag(config: DragConfig = {}): InputRecognizer {
  const max = checkNumber(
    config.maxSimultaneousDrags ?? Infinity,
    "maxSimultaneousDrags",
    true,
  );
  if (Number.isFinite(max) && !Number.isInteger(max))
    throw new Error("maxSimultaneousDrags must be an integer.");
  return recognizer("drag", {
    threshold: checkNumber(config.threshold ?? 3, "threshold"),
    maxSimultaneousDrags: max,
  });
}

/** Recognizes an exclusive two-touch pinch, including centroid movement. */
export function pinch(): InputRecognizer {
  return recognizer("pinch", {});
}

/** Classifies successful one- or three-touch releases by displacement and elapsed time. */
export function swipe(config: SwipeConfig = {}): InputRecognizer {
  const fingers = [...new Set<1 | 3>(config.fingers ?? [1])].sort();
  if (!fingers.length || fingers.some((count) => count !== 1 && count !== 3)) {
    throw new Error("Swipe fingers must contain 1 or 3.");
  }
  return recognizer("swipe", {
    fingers,
    minDistance: checkNumber(config.minDistance ?? 50, "minDistance"),
    maxDuration: checkNumber(config.maxDuration ?? 500, "maxDuration"),
    joinWindow: checkNumber(config.joinWindow ?? 150, "joinWindow"),
  });
}

/** Coordinates contact-count competition independently for targeted and global scopes. */
class GestureRecognition {
  #input: InputControl;
  #options: Partial<RecognizerOptions> = {};
  #groups = new Map<string, ContactGroup>();
  #endingGroups = new Map<InputPointer, ContactGroup[]>();
  #captureOwners = new Map<InputPointer, Set<ContactGroup>>();
  #unsubscribe: () => void;
  #waitingForRelease: Set<number>;

  constructor(input: InputControl) {
    this.#input = input;
    this.#waitingForRelease = new Set(
      input.activePointers.map((pointer) => pointer.id),
    );
    this.#unsubscribe = inputEventServices(input).observe((change) =>
      this.#onInput(change),
    );
  }

  /** Adds one recognizer; already-down contacts are never adopted by a new installation. */
  install<Name extends RecognizerName>(
    name: Name,
    options: RecognizerOptions[Name],
  ): () => void {
    Object.assign(this.#options, { [name]: options });
    return () => {
      delete this.#options[name];
      for (const group of this.#groupSnapshot()) {
        group.enabled.delete(name);
        if (name === "drag") this.#endDrag(group, true);
        if (name === "pinch") this.#endPinch(group, true);
        if (
          !group.drag &&
          !group.pinch &&
          !(group.contacts.size === 3 && group.enabled.has("swipe"))
        )
          this.#releaseCaptures(group);
      }
      if (Object.keys(this.#options).length === 0) {
        this.#reset();
        this.#unsubscribe();
        runtimes.delete(this.#input);
      }
    };
  }

  /** Processes targeted recognition before the corresponding global recognition. */
  #onInput(change: InputChange): void {
    if (change.type === "reset") {
      this.#reset();
      return;
    }
    if (change.type === "remove") {
      for (const group of this.#groupSnapshot()) {
        if (group.pinch?.owner !== change.object) continue;
        for (const pointer of [...group.contacts.values()])
          this.#input.cancelPointer(pointer);
      }
      return;
    }
    const { pointer } = change;
    if (this.#waitingForRelease.size) {
      if (change.type === "down") this.#waitingForRelease.add(pointer.id);
      if (change.type === "up") this.#waitingForRelease.delete(pointer.id);
      return;
    }
    if (change.type === "down") {
      if (pointer.originOwner) this.#addPointer("object", pointer);
      if (this.#input.hasPointer(pointer) && !pointer.claimed)
        this.#addPointer("global", pointer);
      return;
    }
    if (change.type === "beforeUp") {
      const ending = this.#groupSnapshot().filter((group) =>
        group.active.has(pointer.id),
      );
      this.#endingGroups.set(pointer, ending);
      for (const group of ending) {
        group.active.delete(pointer.id);
        group.releasing = true;
        if (change.canceled) group.blocked = true;
        if (!group.active.size && this.#groups.get(group.key) === group)
          this.#groups.delete(group.key);
      }
      return;
    }
    const groups =
      change.type === "up"
        ? (this.#endingGroups.get(pointer) ?? [])
        : this.#groupSnapshot();
    if (change.type === "up") this.#endingGroups.delete(pointer);
    for (const group of groups) {
      if (!group.alive || !group.contacts.has(pointer.id)) continue;
      if (change.type === "claim") {
        if (group.scope === "global") this.#cancelGroupRecognition(group);
      } else if (change.type === "move") {
        if (!group.blocked && !group.releasing)
          this.#updatePointerGestures(group, pointer);
      } else if (change.type === "up") {
        this.#finishPointerGestures(group, pointer, change.canceled === true);
      }
    }
  }

  /** Keeps each starting object independent while global touch groups span objects. */
  #addPointer(scope: Scope, pointer: InputPointer): void {
    const touch = pointer.lastEvent.pointerType === "touch";
    const ownerKey = scope === "object" ? pointer.originOwner!.id : "engine";
    const key = `${scope}:${ownerKey}:${touch ? "touch" : pointer.id}`;
    let group = this.#groups.get(key);
    if (!group) {
      group = {
        key,
        scope,
        owner: pointer.originOwner,
        contacts: new Map(),
        active: new Set(),
        captured: new Set(),
        drag: null,
        pinch: null,
        blocked: false,
        releasing: false,
        alive: true,
        enabled: new Set(Object.keys(this.#options) as RecognizerName[]),
      };
      this.#groups.set(key, group);
    }
    group.contacts.set(pointer.id, pointer);
    group.active.add(pointer.id);
    if (group.blocked || group.releasing) {
      this.#cancelGroupRecognition(group);
      return;
    }
    const count = group.contacts.size;
    if (count > 1) this.#endDrag(group, true);
    if (!group.alive || group.blocked) return;
    if (count !== 2) this.#endPinch(group, true);
    if (!group.alive || group.blocked) return;
    if (count === 2 && group.enabled.has("pinch") && this.#options.pinch)
      this.#startPinch(group);
    if (
      count === 3 &&
      group.enabled.has("swipe") &&
      this.#options.swipe?.fingers.includes(3)
    )
      this.#capture(group);
    if (count > 3) this.#cancelGroupRecognition(group);
  }

  /** Advances only the recognizer matching the group's current contact count. */
  #updatePointerGestures(group: ContactGroup, pointer: InputPointer): void {
    if (
      group.contacts.size === 1 &&
      group.enabled.has("drag") &&
      this.#options.drag
    ) {
      if (!group.drag) {
        const distance = Math.hypot(
          pointer.x - pointer.startX,
          pointer.y - pointer.startY,
        );
        if (distance < this.#options.drag.threshold) return;
        group.drag = pointer;
        this.#capture(group);
        this.#enforceDragLimit();
        if (group.drag !== pointer || !this.#input.hasPointer(pointer)) return;
        this.#emit(group, pointer.owner, "dragStart", {
          objectId: pointer.owner?.id ?? null,
          pointerId: pointer.id,
          start: this.#startPosition(pointer),
          button: pointer.button,
          isWithinEngine: pointer.isWithinEngine,
          handoffTo: (destination) =>
            this.#handoffDrag(group, pointer, destination),
        });
      }
      if (group.drag !== pointer || group.blocked || !group.alive) return;
      const start = this.#startPosition(pointer);
      const position = this.#position(pointer);
      this.#emit(group, pointer.owner, "drag", {
        objectId: pointer.owner?.id ?? null,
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
        handoffTo: (destination) =>
          this.#handoffDrag(group, pointer, destination),
      });
    } else if (group.pinch) {
      const session = group.pinch;
      session.current = this.#pinchSnapshot(group, false);
      this.#emit(group, session.owner, "pinch", {
        objectId: session.owner?.id ?? null,
        gestureId: session.id,
        start: session.start,
        current: session.current,
        handoffTo: (destination) =>
          this.#handoffPinch(group, session, destination),
      });
    }
  }

  /** Emits a group's terminal gestures and waits for every member to lift before reuse. */
  #finishPointerGestures(
    group: ContactGroup,
    pointer: InputPointer,
    canceled: boolean,
  ): void {
    group.active.delete(pointer.id);
    group.releasing = true;
    if (canceled) group.blocked = true;
    this.#endDrag(group, canceled || group.blocked);
    this.#endPinch(group, canceled || group.blocked);
    if (group.active.size) return;
    if (this.#groups.get(group.key) === group) this.#groups.delete(group.key);
    group.alive = false;
    this.#releaseCaptures(group);
    if (!group.blocked) this.#fireSwipe(group);
  }

  /** Cancels derived recognition without terminating any raw pointer stream. */
  #cancelGroupRecognition(group: ContactGroup): void {
    group.blocked = true;
    this.#endDrag(group, true);
    this.#endPinch(group, true);
    this.#releaseCaptures(group);
  }

  /** Starts pinch at the second contact's arrival, preserving both origin captures. */
  #startPinch(group: ContactGroup): void {
    const session: PinchSession = {
      owner: group.owner,
      start: this.#pinchSnapshot(group, false),
      current: this.#pinchSnapshot(group, false),
      id: [...group.contacts.keys()].join("-"),
    };
    group.pinch = session;
    this.#capture(group);
    this.#emit(group, session.owner, "pinchStart", {
      objectId: session.owner?.id ?? null,
      gestureId: session.id,
      start: session.start,
      handoffTo: (destination) =>
        this.#handoffPinch(group, session, destination),
    });
  }

  /** Ends an activated drag exactly once, including reentrant disposal and cancellation. */
  #endDrag(group: ContactGroup, canceled: boolean): void {
    const pointer = group.drag;
    if (!pointer) return;
    group.drag = null;
    this.#emit(group, pointer.owner, "dragEnd", {
      event: pointer.lastEvent,
      objectId: pointer.owner?.id ?? null,
      pointerId: pointer.id,
      start: this.#startPosition(pointer),
      end: this.#position(pointer),
      button: pointer.button,
      canceled,
    });
  }

  /** Ends a pinch using the latest positions, including the native release sample. */
  #endPinch(group: ContactGroup, canceled: boolean): void {
    const session = group.pinch;
    if (!session) return;
    group.pinch = null;
    this.#emit(group, session.owner, "pinchEnd", {
      objectId: session.owner?.id ?? null,
      gestureId: session.id,
      start: session.start,
      current: session.current,
      end: this.#pinchSnapshot(group, false),
      canceled,
    });
  }

  /** Transfers a live drag's raw pointer ownership after native capture succeeds. */
  #handoffDrag(
    group: ContactGroup,
    pointer: InputPointer,
    destination: ElementObject<DomElement> | string,
  ): void {
    if (!group.alive || group.drag !== pointer)
      throw new Error("Drag is no longer active.");
    this.#input.handoffPointer(pointer, destination);
  }

  /** Changes pinch delivery without moving either finger's capture or raw owner. */
  #handoffPinch(
    group: ContactGroup,
    session: PinchSession,
    destination: ElementObject<DomElement> | string,
  ): void {
    if (!group.alive || group.pinch !== session)
      throw new Error("Pinch is no longer active.");
    session.owner = this.#input.resolveHandoffDestination(destination).object;
  }

  /** Computes the current pair geometry in all spaces; distance remains screen pixels. */
  #pinchSnapshot(group: ContactGroup, start: boolean): PinchSnapshot {
    const pointerPositions = [...group.contacts.values()]
      .slice(0, 2)
      .map((pointer) =>
        start ? this.#startPosition(pointer) : this.#position(pointer),
      );
    const [first, second] = pointerPositions;
    return {
      pointerPositions,
      distance: Math.hypot(
        first.screen.x - second.screen.x,
        first.screen.y - second.screen.y,
      ),
    };
  }

  /** Applies the active-pointer limit once across both recognition scopes. */
  #enforceDragLimit(): void {
    const max = this.#options.drag?.maxSimultaneousDrags ?? Infinity;
    if (max === 0 || max === Infinity) return;
    const pointers = [
      ...new Set(
        [...this.#groups.values()].flatMap((group) =>
          group.drag ? [group.drag] : [],
        ),
      ),
    ];
    pointers.sort((first, second) => first.timestamp - second.timestamp);
    while (pointers.length > max) this.#input.cancelPointer(pointers.shift()!);
  }

  /** Shares native capture between scopes so one cancellation cannot disrupt the other. */
  #capture(group: ContactGroup): void {
    for (const pointer of group.contacts.values()) {
      if (group.captured.has(pointer)) continue;
      let owners = this.#captureOwners.get(pointer);
      if (!owners) {
        owners = new Set();
        this.#captureOwners.set(pointer, owners);
        this.#input.capturePointer(pointer);
      }
      owners.add(group);
      group.captured.add(pointer);
    }
  }

  /** Releases only capture no longer needed by any recognition scope. */
  #releaseCaptures(group: ContactGroup): void {
    for (const pointer of group.captured) {
      const owners = this.#captureOwners.get(pointer);
      owners?.delete(group);
      if (!owners?.size) {
        this.#captureOwners.delete(pointer);
        this.#input.releasePointerCapture(pointer);
      }
    }
    group.captured.clear();
  }

  /** Classifies a completed touch group only when every contact meets the same direction. */
  #fireSwipe(group: ContactGroup): void {
    const options = this.#options.swipe;
    const pointers = [...group.contacts.values()];
    if (
      !group.enabled.has("swipe") ||
      !options ||
      !options.fingers.includes(pointers.length as 1 | 3)
    )
      return;
    if (pointers.some((pointer) => pointer.lastEvent.pointerType !== "touch"))
      return;
    const firstDown = Math.min(...pointers.map((pointer) => pointer.timestamp));
    const lastDown = Math.max(...pointers.map((pointer) => pointer.timestamp));
    const lastUp = Math.max(
      ...pointers.map((pointer) => pointer.lastEvent.timeStamp),
    );
    const duration = lastUp - firstDown;
    if (
      lastDown - firstDown > options.joinWindow ||
      duration < 0 ||
      duration > options.maxDuration
    )
      return;
    let direction: SwipeEventPayload["direction"] | null = null;
    for (const pointer of pointers) {
      const dx = pointer.lastEvent.clientX - pointer.startX;
      const dy = pointer.lastEvent.clientY - pointer.startY;
      if (Math.hypot(dx, dy) < options.minDistance) return;
      const current =
        Math.abs(dx) >= Math.abs(dy)
          ? dx < 0
            ? "left"
            : "right"
          : dy < 0
            ? "up"
            : "down";
      if (direction && current !== direction) return;
      direction = current;
    }
    const average = (start: boolean): PointerPosition => {
      const x =
        pointers.reduce(
          (sum, pointer) =>
            sum + (start ? pointer.startX : pointer.lastEvent.clientX),
          0,
        ) / pointers.length;
      const y =
        pointers.reduce(
          (sum, pointer) =>
            sum + (start ? pointer.startY : pointer.lastEvent.clientY),
          0,
        ) / pointers.length;
      return this.#input.coordinates(x, y);
    };
    this.#emit(group, group.owner, "swipe", {
      objectId: group.owner?.id ?? null,
      pointerIds: pointers.map((pointer) => pointer.id),
      fingers: pointers.length,
      direction: direction!,
      start: average(true),
      end: average(false),
      duration,
    });
  }

  /** Converts the immutable screen-space origin through the current camera. */
  #startPosition(pointer: InputPointer): PointerPosition {
    return this.#input.coordinates(pointer.startX, pointer.startY);
  }

  /** Includes the terminal sample even when no pointermove preceded pointerup. */
  #position(pointer: InputPointer): PointerPosition {
    return this.#input.coordinates(
      pointer.lastEvent.clientX,
      pointer.lastEvent.clientY,
    );
  }

  /** Dispatches one derived callback through the owning engine's failure boundary. */
  #emit<Name extends keyof GestureEventPayloadMap>(
    group: ContactGroup,
    owner: Owner,
    event: Name,
    payload: InputEventPayloadMap[Name],
  ): void {
    this.#input.dispatchGesture(group.scope, owner, event, payload);
  }

  /** Includes retiring groups during reentrant raw terminal callbacks, object scopes first. */
  #groupSnapshot(): ContactGroup[] {
    return [
      ...new Set([
        ...this.#groups.values(),
        ...[...this.#endingGroups.values()].flat(),
      ]),
    ].sort(
      (first, second) =>
        Number(first.scope === "global") - Number(second.scope === "global"),
    );
  }

  /** Silently discards sessions on container replacement or terminal engine teardown. */
  #reset(): void {
    for (const group of this.#groupSnapshot()) {
      group.alive = false;
      group.drag = null;
      group.pinch = null;
      this.#releaseCaptures(group);
    }
    this.#groups.clear();
    this.#endingGroups.clear();
    this.#waitingForRelease.clear();
  }
}
