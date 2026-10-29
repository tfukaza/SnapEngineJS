/** Named application-owned callbacks. Assign null to release a slot. */
export type CallbackDictionary<Entry> = {
  [name: string | symbol]: Entry | null | undefined;
};

interface CallbackSlot<Entry> {
  readonly name: string | symbol;
  readonly value: Entry;
  readonly applicationOwned: boolean;
  disconnect(): void;
}

interface CallbackSlotOptions<Entry> {
  readonly ownerSignal?: AbortSignal;
  readonly entrySignal?: (entry: Entry) => AbortSignal | undefined;
  readonly copyEntry?: (entry: Entry) => Entry;
}

/** Keeps named and private callbacks ordered without exposing private registrations. */
export class CallbackSlots<Entry> {
  readonly callbacks: CallbackDictionary<Entry>;
  #target: CallbackDictionary<Entry> = Object.create(null);
  #slots = new Map<string | symbol, CallbackSlot<Entry>>();
  #ownerSignal?: AbortSignal;
  #entrySignal?: (entry: Entry) => AbortSignal | undefined;
  #copyEntry?: (entry: Entry) => Entry;

  constructor(options: CallbackSlotOptions<Entry> = {}) {
    this.#ownerSignal = options.ownerSignal;
    this.#entrySignal = options.entrySignal;
    this.#copyEntry = options.copyEntry;
    this.callbacks = new Proxy(this.#target, {
      set: (_, name, value: Entry | null | undefined) => {
        this.#assign(name, value, true);
        return true;
      },
      deleteProperty: (_, name) => {
        this.#remove(name);
        delete this.#target[name];
        return true;
      },
    });
  }

  /** Registers an engine service outside the application's named dictionary. */
  addInternal(value: Entry, name = Symbol()): () => void {
    this.#assign(name, value, false);
    const slot = this.#slots.get(name);
    return () => {
      if (slot && this.#slots.get(name) === slot) this.#remove(name);
    };
  }

  /** Captures registration identities so replacements cannot join an active dispatch. */
  snapshot(): readonly CallbackSlot<Entry>[] {
    return [...this.#slots.values()];
  }

  /** Reports whether a captured registration is still installed. */
  has(slot: CallbackSlot<Entry>): boolean {
    return this.#slots.get(slot.name) === slot;
  }

  /** Releases callbacks and their abort listeners independently of dictionary ownership. */
  clear(): void {
    for (const name of this.#slots.keys()) this.#remove(name);
  }

  /** Replaces one slot, detaching the previous entry's abort listener first. */
  #assign(
    name: string | symbol,
    value: Entry | null | undefined,
    applicationOwned: boolean,
  ): void {
    this.#remove(name);
    if (applicationOwned) delete this.#target[name];
    if (value == null || this.#ownerSignal?.aborted) return;
    value = this.#copyEntry?.(value) ?? value;
    const signal = this.#entrySignal?.(value);
    if (signal?.aborted) return;
    const slot: CallbackSlot<Entry> = {
      name,
      value,
      applicationOwned: applicationOwned,
      disconnect: () => signal?.removeEventListener("abort", abort),
    };
    const abort = () => {
      if (this.#slots.get(name) === slot) this.#remove(name);
    };
    this.#slots.set(name, slot);
    if (applicationOwned) this.#target[name] = value;
    signal?.addEventListener("abort", abort, { once: true });
  }

  /** Clears only the currently owned entry; abort cleanup never reaches a replacement. */
  #remove(name: string | symbol): void {
    const slot = this.#slots.get(name);
    if (!slot) return;
    this.#slots.delete(name);
    slot.disconnect();
    if (slot.applicationOwned) delete this.#target[name];
  }
}
