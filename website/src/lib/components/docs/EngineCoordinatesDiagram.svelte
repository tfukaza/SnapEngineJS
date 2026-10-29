<script lang="ts">
  import { onMount } from "svelte";
  import { Engine, ElementObject } from "@snap-engine/core";
  import { drag } from "@snap-engine/core/gestures";
  import type { Point } from "@snap-engine/core/geometry";

  type RegionRuntime = {
    engine: Engine;
    object: ElementObject<HTMLButtonElement>;
    releaseGestures: () => void;
    dragStart: Point | null;
    requestedPosition: Point | null;
    screenOrigin: Point | null;
  };

  type EngineRegion = {
    id: number;
    initial: Point;
    x: number;
    y: number;
    offsetX: number;
    offsetY: number;
    measured: boolean;
    dragging: boolean;
    panel: HTMLElement | null;
    element: HTMLDivElement | null;
    object: HTMLButtonElement | null;
    runtime: RegionRuntime | null;
  };

  /** Keeps server markup at the same authored position used by the live ElementObject. */
  function createRegion(id: number, x: number, y: number): EngineRegion {
    return {
      id,
      initial: { x, y },
      x,
      y,
      offsetX: 0,
      offsetY: 0,
      measured: false,
      dragging: false,
      panel: null,
      element: null,
      object: null,
      runtime: null,
    };
  }

  let viewport: HTMLDivElement;
  let engines = $state([createRegion(1, 36, 72), createRegion(2, 76, 108)]);

  /** Publishes the real object's coordinates after its transform has been written. */
  function publish(region: EngineRegion) {
    const runtime = region.runtime;
    if (!runtime?.screenOrigin) return;
    const world = runtime.object.worldTransform;
    const [screenX, screenY] = runtime.object.screenPosition;
    region.x = world.x;
    region.y = world.y;
    region.offsetX = screenX - runtime.screenOrigin.x - world.x;
    region.offsetY = screenY - runtime.screenOrigin.y - world.y;
    region.measured = true;
  }

  /** Writes a bounded world transform using previously measured Core geometry. */
  function writePosition(region: EngineRegion, position: Point) {
    const runtime = region.runtime;
    const camera = runtime?.engine.camera;
    if (
      !runtime ||
      !camera ||
      camera.viewportWidth <= 0 ||
      camera.viewportHeight <= 0
    )
      return;
    const object = runtime.object;
    object.worldTransform = {
      x: Math.max(
        0,
        Math.min(position.x, camera.viewportWidth - object.box.width),
      ),
      y: Math.max(
        0,
        Math.min(position.y, camera.viewportHeight - object.box.height),
      ),
    };
    object.writeTransform();
    publish(region);
  }

  /** Coalesces input into a task that commits the object's position and readouts together. */
  function requestPosition(region: EngineRegion, position: Point) {
    const runtime = region.runtime;
    if (!runtime) return;
    runtime.requestedPosition = position;
    runtime.object.schedule(
      () => {
        const requested = runtime.requestedPosition;
        runtime.requestedPosition = null;
        if (requested) writePosition(region, requested);
      },
      { stage: "WRITE_1", taskId: "diagram-position" },
    );
  }

  /** Measures the object and mock viewport in a read stage, then clamps in a write stage. */
  function measure(region: EngineRegion) {
    const runtime = region.runtime;
    if (!runtime?.object.hydrated) return;
    runtime.object.schedule(
      () => {
        const bounds = viewport.getBoundingClientRect();
        runtime.screenOrigin = { x: bounds.x, y: bounds.y };
        runtime.engine.camera?.updateViewportBounds();
        runtime.object.readDom();
        runtime.object.schedule(
          () => {
            writePosition(region, runtime.object.worldTransform);
          },
          { stage: "WRITE_1", taskId: "diagram-layout" },
        );
      },
      { stage: "READ_1", taskId: "diagram-measure" },
    );
  }

  /** Creates an independent engine and object, letting Core recognize and capture drag input. */
  function activate(region: EngineRegion) {
    if (!region.element || !region.object) return;
    const engine = new Engine();
    engine.assignDom(region.element);
    engine.hydrate();
    const releaseGestures = engine.input.use(drag());
    const object = new ElementObject<HTMLButtonElement>(engine);
    object.assignDom(region.object);
    object.worldTransform = region.initial;
    const runtime = $state<RegionRuntime>({
      engine,
      object,
      releaseGestures,
      dragStart: null,
      requestedPosition: null,
      screenOrigin: null,
    });
    region.runtime = runtime;
    object.event.input.dragStart = () => {
      runtime.dragStart = {
        x: object.worldTransform.x,
        y: object.worldTransform.y,
      };
      region.dragging = true;
      region.object?.focus({ preventScroll: true });
    };
    object.event.input.drag = ({ delta }) => {
      if (!runtime.dragStart) return;
      requestPosition(region, {
        x: runtime.dragStart.x + delta.x,
        y: runtime.dragStart.y + delta.y,
      });
    };
    object.event.input.dragEnd = () => {
      runtime.dragStart = null;
      region.dragging = false;
    };
    object.event.input.keyDown = ({ event }) => {
      const step = event.shiftKey ? 16 : 4;
      const directions: Record<string, Point> = {
        ArrowLeft: { x: -step, y: 0 },
        ArrowRight: { x: step, y: 0 },
        ArrowUp: { x: 0, y: -step },
        ArrowDown: { x: 0, y: step },
      };
      const delta = directions[event.key];
      if (!delta) return;
      event.preventDefault();
      const position = runtime.requestedPosition ?? object.worldTransform;
      requestPosition(region, {
        x: position.x + delta.x,
        y: position.y + delta.y,
      });
    };
    object.event.dom.resized = () => measure(region);
    engine.event.container.resized.diagram = () => measure(region);
    engine.event.container.moved.diagram = () => measure(region);
    object.hydrate();
    measure(region);
  }

  onMount(() => {
    for (const region of engines) activate(region);
    const observer = new ResizeObserver(() => {
      for (const region of engines) measure(region);
    });
    observer.observe(viewport);
    for (const region of engines)
      if (region.panel) observer.observe(region.panel);
    return () => {
      observer.disconnect();
      for (const region of engines) {
        const runtime = region.runtime;
        if (!runtime) continue;
        runtime.object.destroy(false);
        runtime.releaseGestures();
        runtime.engine.destroy();
        region.runtime = null;
      }
    };
  });
</script>

<figure class="doc-coordinate-demo">
  <div class="browser">
    <div class="browser-chrome" aria-hidden="true">
      <div class="tab-strip">
        <div class="window-controls">
          <span></span><span></span><span></span>
        </div>
        <div class="tab"><span class="favicon"></span> Tab <span>×</span></div>
      </div>
      <div class="toolbar">
        <span>←</span><span>→</span><span>↻</span>
        <div>example.com</div>
        <span>⋮</span>
      </div>
    </div>
    <div class="viewport" bind:this={viewport}>
      <span class="screen-origin"
        >Screen (0, 0) <span aria-hidden="true">· x → y ↓</span></span
      >
      {#each engines as engine (engine.id)}
        <section
          class="engine-panel"
          bind:this={engine.panel}
          aria-label={`Engine ${engine.id}`}
        >
          <h3>Engine {engine.id}</h3>
          <div class="world" bind:this={engine.element}>
            <span class="world-origin">World (0, 0)</span>
            <button
              bind:this={engine.object}
              type="button"
              class:dragging={engine.dragging}
              style:transform={`translate(${engine.initial.x}px, ${engine.initial.y}px)`}
              aria-label={`Object in Engine ${engine.id}. World coordinates ${Math.round(engine.x)}, ${Math.round(engine.y)}. Drag or use arrow keys to move.`}
              >Object</button
            >
          </div>
          <dl>
            <div>
              <dt>World</dt>
              <dd>({Math.round(engine.x)}, {Math.round(engine.y)})</dd>
            </div>
            <div>
              <dt>Screen</dt>
              <dd>
                {engine.measured
                  ? `(${Math.round(engine.offsetX + engine.x)}, ${Math.round(engine.offsetY + engine.y)})`
                  : "—"}
              </dd>
            </div>
          </dl>
        </section>
      {/each}
    </div>
  </div>
  <figcaption>
    Drag either object, or focus it and use the arrow keys. Screen coordinates
    start at the mock browser viewport’s top-left.
  </figcaption>
</figure>

<style>
  .doc-coordinate-demo {
    margin: 3rem 0;
    color: #242424;
    font-family: "Super Pixel", monospace;
    font-size: 0.75rem;
    line-height: 1.5;
  }
  .browser {
    border: 1px solid #777;
    background: #fff;
  }
  .browser-chrome {
    padding-top: 5px;
    background: #d8d8d8;
  }
  .tab-strip {
    display: flex;
    align-items: center;
    gap: 16px;
    padding: 0 8px;
  }
  .window-controls {
    display: flex;
    gap: 4px;
  }
  .window-controls span {
    width: 7px;
    height: 7px;
    border: 1px solid #777;
    border-radius: 50%;
  }
  .tab {
    display: flex;
    align-items: center;
    gap: 5px;
    width: 78px;
    padding: 3px 6px;
    background: #eee;
    font-size: 0.6rem;
  }
  .tab > span:last-child {
    margin-left: auto;
  }
  .favicon {
    width: 7px;
    height: 7px;
    border: 1px solid #777;
  }
  .toolbar {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 5px 8px 6px;
    background: #eee;
    line-height: 1;
  }
  .toolbar div {
    flex: 1;
    min-width: 0;
    padding: 3px 7px;
    border: 1px solid #aaa;
    color: #666;
    font-size: 0.6rem;
  }
  .viewport {
    position: relative;
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 28px;
    padding: 52px 28px 28px;
    border-top: 1px solid #777;
  }
  .screen-origin {
    position: absolute;
    top: 12px;
    left: 12px;
    font-size: 0.65rem;
  }
  .screen-origin > span {
    color: #666;
  }
  .engine-panel {
    min-width: 0;
  }
  .engine-panel + .engine-panel {
    margin-top: 44px;
  }
  .engine-panel h3 {
    margin: 0 0 12px;
    font: inherit;
  }
  .world {
    position: relative;
    height: 190px;
    outline: 1px solid #777;
    outline-offset: -1px;
    background: #f7f7f7;
  }
  .world-origin {
    position: absolute;
    top: 8px;
    left: 8px;
    color: #666;
    font-size: 0.6rem;
    pointer-events: none;
  }
  button {
    position: absolute;
    left: 0;
    top: 0;
    box-sizing: border-box;
    width: 72px;
    height: 40px;
    padding: 0;
    border: 1px solid #242424;
    border-radius: 0;
    background: #fff;
    color: inherit;
    font: inherit;
    cursor: grab;
    touch-action: none;
    user-select: none;
  }
  button:focus-visible {
    outline: 2px solid #242424;
    outline-offset: 3px;
  }
  button.dragging {
    cursor: grabbing;
  }
  dl {
    display: grid;
    gap: 4px;
    margin: 12px 0 0;
    font-size: 0.65rem;
  }
  dl > div {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 12px;
  }
  dt {
    width: 52px;
    color: #666;
  }
  dd {
    margin: 0;
    font-variant-numeric: tabular-nums;
  }
  figcaption {
    padding: 12px 16px 0;
    color: #666;
    font-size: 0.65rem;
  }
  @media (max-width: 540px) {
    .viewport {
      grid-template-columns: 1fr;
      gap: 24px;
      padding: 48px 16px 20px;
    }
    .engine-panel + .engine-panel {
      margin-top: 0;
    }
    .world {
      height: 170px;
    }
  }
</style>
