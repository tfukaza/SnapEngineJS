import type { Engine } from "./engine";

/** Runtime class used for typed discovery; subclasses match their base class. */
export type ObjectType<T extends object> = abstract new (...args: any[]) => T;

export interface QueryDiagnostic {
  readonly code: "ambiguous-type";
  readonly type: string;
  readonly ids: readonly string[];
}

/** Read-only discovery of successfully activated objects in one Engine. */
export interface EngineQuery {
  /** Returns a runtime ID match, or the unique instance when no ID is given. */
  get<T extends object>(type: ObjectType<T>, id?: string): T | null;
  /** Captures current membership in activation order, including subclasses. */
  all<T extends object>(type: ObjectType<T>): readonly T[];
  /** Primes immediately, then reports completed membership changes until disposed. */
  subscribe<T extends object>(
    type: ObjectType<T>,
    callback: (objects: readonly T[]) => void,
  ): () => void;
  readonly diagnostics: readonly QueryDiagnostic[];
}

type RuntimeObject = { readonly id: string; readonly queryReady?: boolean };

/** Engine-owned inventory; scheduler indexes remain private implementation details. */
export class ObjectRegistry implements EngineQuery {
  #engine: Engine;
  #objects = new Map<string, RuntimeObject>();
  #listeners = new Set<() => void>();
  #pending = false;
  #diagnostics = new Map<ObjectType<object>, QueryDiagnostic>();

  /** Creates the inventory owned by one engine without activating browser services. */
  constructor(engine: Engine) {
    this.#engine = engine;
  }

  /** Publishes an object only after its complete activation succeeds. */
  register(object: RuntimeObject): void {
    this.#objects.set(object.id, object);
    this.#notify();
  }

  /** Removes an object before any teardown callback can query it. */
  unregister(object: RuntimeObject): void {
    if (this.#objects.get(object.id) !== object) return;
    this.#objects.delete(object.id);
    this.#notify();
  }

  /** Returns only this engine's active matches, never its mutable inventory. */
  all<T extends object>(type: ObjectType<T>): readonly T[] {
    if (!this.#engine.hydrated) return Object.freeze([]);
    return Object.freeze(
      [...this.#objects.values()].filter(
        (value): value is RuntimeObject & T =>
          value instanceof type && value.queryReady !== false,
      ),
    );
  }

  /** Resolves runtime identity; an ambiguous type-only lookup never silently picks an owner. */
  get<T extends object>(type: ObjectType<T>, id?: string): T | null {
    if (id !== undefined) {
      if (!this.#engine.hydrated) return null;
      const object = this.#objects.get(id);
      return object instanceof type && object.queryReady !== false
        ? object
        : null;
    }
    const matches = this.all(type);
    if (matches.length <= 1) {
      this.#diagnostics.delete(type);
      return matches[0] ?? null;
    }
    this.#diagnostics.set(
      type,
      Object.freeze({
        code: "ambiguous-type",
        type: type.name,
        ids: Object.freeze(matches.map((value) => (value as RuntimeObject).id)),
      }),
    );
    if (process.env.NODE_ENV !== "production")
      throw new Error(
        `Ambiguous ${type.name} query: supply a runtime ID (${matches.length} active instances).`,
      );
    return null;
  }

  /** Copies current ambiguity diagnostics, dropping conflicts that have resolved. */
  get diagnostics(): readonly QueryDiagnostic[] {
    for (const type of this.#diagnostics.keys()) {
      const matches = this.all(type) as readonly RuntimeObject[];
      if (matches.length < 2) this.#diagnostics.delete(type);
      else
        this.#diagnostics.set(
          type,
          Object.freeze({
            code: "ambiguous-type",
            type: type.name,
            ids: Object.freeze(matches.map((value) => value.id)),
          }),
        );
    }
    return Object.freeze([...this.#diagnostics.values()]);
  }

  /** Delivers immutable membership snapshots, coalesced after lifecycle transitions. */
  subscribe<T extends object>(
    type: ObjectType<T>,
    callback: (objects: readonly T[]) => void,
  ): () => void {
    let previous = this.all(type);
    const listener = () => {
      const current = this.all(type);
      if (
        current.length === previous.length &&
        current.every((value, index) => value === previous[index])
      )
        return;
      previous = current;
      this.#engine.runCallback(() => callback(current), "query.membership");
    };
    this.#listeners.add(listener);
    try {
      callback(previous);
    } catch (error) {
      this.#listeners.delete(listener);
      throw error;
    }
    return () => {
      this.#listeners.delete(listener);
    };
  }

  /** Captures retained objects for engine teardown, even after the engine stops. @internal */
  get retainedObjects(): readonly RuntimeObject[] {
    return [...this.#objects.values()];
  }

  /** Releases terminal inventory and subscriber closures. */
  dispose(): void {
    this.#objects.clear();
    this.#listeners.clear();
    this.#diagnostics.clear();
  }

  /** Defers observers so they never see partial hydration or rollback. */
  #notify(): void {
    if (this.#pending) return;
    this.#pending = true;
    queueMicrotask(() => {
      this.#pending = false;
      for (const listener of [...this.#listeners])
        if (this.#listeners.has(listener)) listener();
    });
  }
}
