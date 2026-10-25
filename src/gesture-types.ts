import type { PointerPosition } from "./geometry";
import type { GestureHandoffControl } from "./input";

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

export interface swipeProp {
  objectId: string | null;
  pointerIds: number[];
  fingers: number;
  direction: "left" | "right" | "up" | "down";
  start: PointerPosition;
  end: PointerPosition;
  duration: number;
}

export interface GestureEventPayloadMap {
  dragStart: dragStartProp;
  drag: dragProp;
  dragEnd: dragEndProp;
  pinchStart: pinchStartProp;
  pinch: pinchProp;
  pinchEnd: pinchEndProp;
  swipe: swipeProp;
}
