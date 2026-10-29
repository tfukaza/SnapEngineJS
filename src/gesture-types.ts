import type { PointerPosition } from "./geometry";
import type { GestureHandoffControl } from "./input";

export interface DragStartEventPayload extends GestureHandoffControl {
  objectId: string | null;
  pointerId: number;
  start: PointerPosition;
  button: number;
  isWithinEngine: boolean;
}

export interface DragEventPayload extends GestureHandoffControl {
  objectId: string | null;
  pointerId: number;
  start: PointerPosition;
  position: PointerPosition;
  delta: PointerPosition;
  button: number;
}

export interface DragEndEventPayload {
  event: PointerEvent;
  objectId: string | null;
  pointerId: number;
  start: PointerPosition;
  end: PointerPosition;
  button: number;
  canceled: boolean;
}

export interface PinchSnapshot {
  pointerPositions: PointerPosition[];
  distance: number;
}

export interface PinchStartEventPayload extends GestureHandoffControl {
  objectId: string | null;
  gestureId: string;
  start: PinchSnapshot;
}

export interface PinchEventPayload extends GestureHandoffControl {
  objectId: string | null;
  gestureId: string;
  start: PinchSnapshot;
  current: PinchSnapshot;
}

export interface PinchEndEventPayload {
  objectId: string | null;
  gestureId: string;
  start: PinchSnapshot;
  current: PinchSnapshot;
  end: PinchSnapshot;
  canceled: boolean;
}

export interface SwipeEventPayload {
  objectId: string | null;
  pointerIds: number[];
  fingers: number;
  direction: "left" | "right" | "up" | "down";
  start: PointerPosition;
  end: PointerPosition;
  duration: number;
}

export interface GestureEventPayloadMap {
  dragStart: DragStartEventPayload;
  drag: DragEventPayload;
  dragEnd: DragEndEventPayload;
  pinchStart: PinchStartEventPayload;
  pinch: PinchEventPayload;
  pinchEnd: PinchEndEventPayload;
  swipe: SwipeEventPayload;
}
