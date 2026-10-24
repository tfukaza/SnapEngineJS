import { BaseObject, FrameTask } from "./object";
import type { FrameStages } from "./object";
import type { Engine } from "./engine";
import type { FrameInfo } from "./frame-controller";

type renderEntry = Map<string, Map<string, FrameTask>>;

interface RenderQueue {
  READ_1: renderEntry;
  WRITE_1: renderEntry;
  READ_2: renderEntry;
  WRITE_2: renderEntry;
  READ_3: renderEntry;
  WRITE_3: renderEntry;
}

/**
 * Central state manager shared across all engine instances.
 *
 * Manages global state including:
 * - Unique object ID generation
 * - Shared render queues for synchronized rendering across all engines
 * - Shared data storage
 * - Engine instance registry
 *
 * This is a singleton - only one instance exists per application.
 * Multiple Engine instances share the same GlobalManager and render pipeline.
 */
class GlobalManager {
  static #instance: GlobalManager | null = null;

  #engineObjectTables: Map<Engine, Record<string, BaseObject>>;
  #data: any;
  #id: number;

  currentStage:
    "IDLE" | "READ_1" | "WRITE_1" | "READ_2" | "WRITE_2" | "READ_3" | "WRITE_3";
  queue: RenderQueue;

  private constructor() {
    this.#engineObjectTables = new Map();
    this.#data = {};
    this.#id = 0;
    this.currentStage = "IDLE";
    this.queue = {
      READ_1: new Map(),
      WRITE_1: new Map(),
      READ_2: new Map(),
      WRITE_2: new Map(),
      READ_3: new Map(),
      WRITE_3: new Map(),
    };
  }

  /**
   * Gets the singleton instance of GlobalManager.
   * Creates it if it doesn't exist yet.
   *
   * @returns The GlobalManager singleton instance
   */
  static getInstance(): GlobalManager {
    if (!GlobalManager.#instance) {
      GlobalManager.#instance = new GlobalManager();
    }
    return GlobalManager.#instance;
  }

  /**
   * Resets the singleton instance. Useful for testing.
   * WARNING: This will affect all Engine instances using this GlobalManager.
   */
  static resetInstance(): void {
    GlobalManager.#instance = null;
  }

  /**
   * Registers an Engine instance.
   * Called automatically by Engine constructor.
   *
   * @param engine - The Engine instance to register
   * @internal
   */
  registerEngine(engine: Engine): void {
    const shouldStartRenderLoop = this.#engineObjectTables.size === 0;

    if (!this.#engineObjectTables.has(engine)) {
      this.#engineObjectTables.set(engine, {});
    }

    // Start the global render loop if this is the first engine
    if (shouldStartRenderLoop) {
      this.#startRenderLoop();
    }
  }

  /**
   * Unregisters an Engine instance from the global render pipeline.
   * Should be called when an Engine is destroyed.
   *
   * @param engine - The Engine instance to unregister
   * @internal
   */
  unregisterEngine(engine: Engine): void {
    this.#engineObjectTables.delete(engine);

    // Stop the global render loop if no engines remain
    if (this.#engineObjectTables.size === 0) {
      this.#stopRenderLoop();
    }
  }

  #animationFrameId: number | null = null;

  /**
   * Starts the global render loop.
   * Batches render stages across all engines to prevent layout thrashing.
   * @internal
   */
  #startRenderLoop(): void {
    if (this.#animationFrameId !== null) {
      return; // Already running
    }

    this.#animationFrameId = window.requestAnimationFrame(this.#processFrame);
  }

  /**
   * Runs one shared frame. Frame subscribers receive the browser's monotonic
   * timestamp; animation and debug integrations retain the wall-clock timestamp.
   */
  #processFrame = (frameTimestamp: number): void => {
    const timestamp = Date.now();
    const engines = [...this.#engineObjectTables.keys()];
    const frame: FrameInfo = Object.freeze({ timestamp: frameTimestamp });
    for (const engine of engines) {
      if (this.#engineObjectTables.has(engine)) {
        engine.processFrame(frame);
      }
    }

    void this.#processRenderStages(timestamp);
  };

  /**
   * Drains render stages in read/write order, with collision and animation
   * updates placed after their prerequisite geometry has been measured.
   */
  async #processRenderStages(timestamp: number): Promise<void> {
    await this.#drainStage("READ_1");
    for (const engine of this.#engineObjectTables.keys()) {
      engine.processCollisions();
    }

    await this.#drainStage("WRITE_1");
    await this.#drainStage("READ_2");
    await this.#drainStage("WRITE_2");
    for (const engine of this.#engineObjectTables.keys()) {
      engine.processAnimations(timestamp);
    }

    await this.#drainStage("READ_3");
    await this.#drainStage("WRITE_3");
    this.currentStage = "IDLE";
    for (const engine of this.#engineObjectTables.keys()) {
      engine.processPostRender(timestamp);
    }

    this.#animationFrameId =
      this.#engineObjectTables.size > 0
        ? window.requestAnimationFrame(this.#processFrame)
        : null;
  }

  /**
   * Takes this stage's queue snapshot before executing any tasks. Tasks queued
   * for the same stage during execution therefore wait until the next frame.
   */
  async #drainStage(stage: FrameStages): Promise<void> {
    this.currentStage = stage;
    const batch = this.queue[stage];
    this.queue[stage] = new Map();
    for (const engine of this.#engineObjectTables.keys()) {
      await engine.processStage(stage, batch);
    }
  }

  /**
   * Stops the global render loop.
   * @internal
   */
  #stopRenderLoop(): void {
    if (this.#animationFrameId !== null) {
      window.cancelAnimationFrame(this.#animationFrameId);
      this.#animationFrameId = null;
    }
  }

  /**
   * Generates a unique identifier for objects.
   *
   * @returns A unique string ID that increments with each call.
   */
  createId() {
    this.#id++;
    return this.#id.toString();
  }

  /** Shared application data; each asset package owns its stored values. */
  get data(): any {
    return this.#data;
  }

  /** Returns the live object table owned by a registered engine. */
  getEngineObjectTable(engine: Engine): Record<string, BaseObject> {
    const table = this.#engineObjectTables.get(engine);
    if (!table) {
      throw new Error("Cannot get an object table for an unregistered engine.");
    }

    return table;
  }

  /** Registers an object in its engine's table under its generated ID. */
  registerObject(object: BaseObject): void {
    if (!object.engine) {
      throw new Error("Cannot register an object without an engine.");
    }

    const table = this.getEngineObjectTable(object.engine);
    table[object.id] = object;
  }

  /** Removes an object from its engine's live lookup table. */
  unregisterObject(object: BaseObject): void {
    const table = this.getEngineObjectTable(object.engine);
    delete table[object.id];
  }
}

export { GlobalManager };
