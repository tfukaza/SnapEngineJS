import { CallbackSlots, type CallbackDictionary } from "./callback-slots";

export interface FrameInfo {
  /** The timestamp supplied by the shared requestAnimationFrame callback. */
  readonly timestamp: number;
}

export type FrameCallback = (frame: FrameInfo) => void;

/** A named frame callback and its optional independent cancellation lifetime. */
export interface FrameCallbackEntry {
  readonly callback: FrameCallback;
  readonly signal?: AbortSignal;
}

/**
 * Engine-owned subscription point for work that must run at the beginning of
 * SnapEngine's shared animation frame, before any render-stage queue is read.
 */
export interface FrameController {
  /** Aborts before this Engine tears down its input listeners. */
  readonly signal: AbortSignal;

  /** Named callbacks run in assignment order; null removes an entry. */
  readonly callbacks: CallbackDictionary<FrameCallbackEntry>;
}

/** @internal Engine owns this concrete implementation and its lifecycle. */
export class EngineFrameController implements FrameController {
  #controller = new AbortController();
  #invoke: (callback: () => unknown) => void;
  #slots = new CallbackSlots<FrameCallbackEntry>({
    ownerSignal: this.#controller.signal,
    entrySignal: (entry) => entry.signal,
    copyEntry: ({ callback, signal }) => Object.freeze({ callback, signal }),
  });
  readonly callbacks = this.#slots.callbacks;

  constructor(invoke: (callback: () => unknown) => void) {
    this.#invoke = invoke;
  }

  get signal(): AbortSignal {
    return this.#controller.signal;
  }

  /** Delivers a subscription snapshot synchronously, retiring the owner on callback failure. */
  processFrame(frame: FrameInfo): void {
    if (this.#controller.signal.aborted) return;

    for (const slot of this.#slots.snapshot()) {
      if (!this.#slots.has(slot) || slot.value.signal?.aborted) continue;
      this.#invoke(() => slot.value.callback(frame));
      if (this.#controller.signal.aborted) break;
    }
  }

  /** Aborts the controller once and releases every external abort listener. */
  destroy(): void {
    if (this.#controller.signal.aborted) return;

    this.#controller.abort();
    this.#slots.clear();
  }
}
