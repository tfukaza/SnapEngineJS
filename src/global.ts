import type { BaseObject } from "./object";
import type { FrameTask, FrameTaskQueue, FrameStage } from "./frame-task";
import type { Engine } from "./engine";
import { reportConsumerError, releaseSafely } from "./errors";
import type { FrameInfo } from "./frame-controller";

type FrameTaskQueues = Record<FrameStage, FrameTaskQueue>;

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
  frameTaskQueues: FrameTaskQueues;

  private constructor() {
    this.#engineObjectTables = new Map();
    this.#data = {};
    this.#id = 0;
    this.currentStage = "IDLE";
    this.frameTaskQueues = {
      READ_1: new Map(),
      WRITE_1: new Map(),
      READ_2: new Map(),
      WRITE_2: new Map(),
      READ_3: new Map(),
      WRITE_3: new Map(),
    };
  }

  /** Enqueues work, replacing only the same task identity on the same object and stage. */
  enqueueTask(stage: FrameStage, task: FrameTask): void {
    const stageQueue = this.frameTaskQueues[stage];
    let objectTasks = stageQueue.get(task.object.id);
    if (!objectTasks) {
      objectTasks = new Map();
      stageQueue.set(task.object.id, objectTasks);
    }
    objectTasks.set(task.id, task);
  }

  /** Removes queued work for one object; snapshotted work is canceled by its lifetime signal. */
  removeObjectTasks(objectId: string): void {
    for (const stageQueue of Object.values(this.frameTaskQueues))
      stageQueue.delete(objectId);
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
   * Called automatically by Engine hydration.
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
    for (const queue of Object.values(this.frameTaskQueues)) {
      for (const [id, tasks] of queue) {
        if (tasks.values().next().value?.object.engine === engine)
          queue.delete(id);
      }
    }

    // Stop the global render loop if no engines remain
    if (this.#engineObjectTables.size === 0) {
      this.#stopRenderLoop();
    }
  }

  #animationFrameId: number | null = null;
  #frameInProgress = false;
  #afterFrame = new Set<() => void>();

  /** Defers failure presentation until IDLE without depending on a retired engine's queues. @internal */
  afterFrame(callback: () => void): void {
    if (this.#frameInProgress) this.#afterFrame.add(callback);
    else callback();
  }

  /**
   * Starts the global render loop.
   * Batches render stages across all engines to prevent layout thrashing.
   * @internal
   */
  #startRenderLoop(): void {
    if (this.#animationFrameId !== null || this.#frameInProgress) {
      return; // Already running
    }

    this.#animationFrameId = window.requestAnimationFrame(this.#processFrame);
  }

  /**
   * Runs one shared frame. Frame subscribers receive the browser's monotonic
   * timestamp; animation and debug integrations retain the wall-clock timestamp.
   */
  #processFrame = async (frameTimestamp: number): Promise<void> => {
    this.#animationFrameId = null;
    this.#frameInProgress = true;
    try {
      const timestamp = Date.now();
      const frame: FrameInfo = Object.freeze({ timestamp: frameTimestamp });
      this.#runEngines((engine) => engine.processFrame(frame), "frame");
      await this.#drainStage("READ_1");
      this.#runEngines((engine) => engine.processCollisions(), "collision");
      await this.#drainStage("WRITE_1");
      await this.#drainStage("READ_2");
      await this.#drainStage("WRITE_2");
      this.#runEngines(
        (engine) => engine.processAnimations(timestamp),
        "animation",
      );
      await this.#drainStage("READ_3");
      await this.#drainStage("WRITE_3");
      this.currentStage = "IDLE";
      this.#runEngines(
        (engine) => engine.processPostRender(timestamp),
        "postRender",
      );
    } catch (error) {
      // Engine work is isolated below; retain diagnostics for scheduler failures too.
      reportConsumerError(error);
    } finally {
      this.currentStage = "IDLE";
      for (const callback of this.#afterFrame) releaseSafely(callback);
      this.#afterFrame.clear();
      this.#frameInProgress = false;
      if (this.#engineObjectTables.size > 0) this.#startRenderLoop();
    }
  };

  /** Visits a snapshot so registration or retirement cannot duplicate work within a phase. */
  #runEngines(callback: (engine: Engine) => void, source: string): void {
    for (const engine of [...this.#engineObjectTables.keys()]) {
      engine.runCallback(() => callback(engine), source);
    }
  }

  /**
   * Takes this stage's queue snapshot before executing any tasks. Tasks queued
   * for the same stage during execution therefore wait until the next frame.
   */
  async #drainStage(stage: FrameStage): Promise<void> {
    this.currentStage = stage;
    const batch = this.frameTaskQueues[stage];
    this.frameTaskQueues[stage] = new Map();
    for (const engine of [...this.#engineObjectTables.keys()]) {
      if (!engine.hydrated) continue;
      try {
        await engine.processStage(stage, batch);
      } catch (error) {
        engine.fail(error, stage);
      }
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

  /** Looks up a registered engine without requiring activation to have completed. @internal */
  findEngineObjectTable(
    engine: Engine,
  ): Record<string, BaseObject> | undefined {
    return this.#engineObjectTables.get(engine);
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
    const table = this.#engineObjectTables.get(object.engine);
    if (table) delete table[object.id];
  }
}

export { GlobalManager };
