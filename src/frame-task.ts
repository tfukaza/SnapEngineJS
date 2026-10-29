import type { BaseObject } from "./object";

export type FrameReadStage = "READ_1" | "READ_2" | "READ_3";
export type FrameWriteStage = "WRITE_1" | "WRITE_2" | "WRITE_3";
export type FrameStage = FrameReadStage | FrameWriteStage;
export type FrameTaskCallback = () => void | Promise<void>;

/** Tasks in one stage, grouped by object identity and then task identity. */
export type FrameTaskQueue = Map<string, Map<string, FrameTask>>;

/** The stage and optional replacement identity for scheduled work. */
export interface FrameTaskOptions {
  stage: FrameStage;
  taskId?: string;
}

/** A cancellable named group of object-bound callbacks in one render stage. */
export class FrameTask {
  id: string;
  object: BaseObject;
  callbacks: null | Array<FrameTaskCallback>;
  readonly signal: AbortSignal;

  constructor(
    object: BaseObject,
    callback: null | FrameTaskCallback,
    id: string | null = null,
  ) {
    this.id = id ?? object.engine.createId();
    this.object = object;
    this.signal = object.hydrationSignal;
    this.callbacks = callback ? [callback.bind(object)] : null;
  }

  /** Appends an object-bound callback, restoring a previously canceled task. */
  addCallback(callback: FrameTaskCallback) {
    if (this.callbacks) {
      this.callbacks.push(callback.bind(this.object));
    } else {
      this.callbacks = [callback.bind(this.object)];
    }
  }

  /** Clears callbacks while leaving the task's queue identity available. */
  cancel() {
    this.callbacks = null;
  }
}
