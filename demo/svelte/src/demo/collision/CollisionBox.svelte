<script lang="ts">
  import { observeActivation } from "@snap-engine/core/internal";
  import { getRuntimeParent } from "@snap-engine/core/internal/svelte";
  const runtimeParent = getRuntimeParent();

  import { getContext, onMount, onDestroy } from "svelte";
  import { RectCollider } from "@snap-engine/core/collision";
  import type { Engine } from "@snap-engine/core";
  import type { ElementObject } from "@snap-engine/core";
  import Drag from "../../lib/Drag.svelte";

  let { 
    title = "Box", 
    initialX = 0, 
    initialY = 0, 
    width = 150, 
    height = 150,
    onCollisionBegin = null,
    onCollisionEnd = null
  } = $props<{
    title?: string;
    initialX?: number;
    initialY?: number;
    width?: number;
    height?: number;
    onCollisionBegin?: (() => void) | null;
    onCollisionEnd?: (() => void) | null;
  }>();

  let element: HTMLElement;
  let engine: Engine = getContext("engine");
  let object: ElementObject | undefined = $state(undefined);
  let collider: RectCollider;

  let isDragging = $state(false);
  let isColliding = $state(false);
  let logs: string[] = $state([]);

  function addLog(message: string) {
    logs = [message, ...logs].slice(0, 5);
  }

  onMount(() => observeActivation(runtimeParent, () => {


    // Ensure global select array exists
    if (!engine.global?.data.select) {
        engine.global!.data.select = [];
    }

    if (!object) {
      return;
    }
    
    // Add collider
    collider = new RectCollider(engine, object, 0, 0, width, height);
    object.addCollider(collider);

    // Collision events
    collider.event.collider.contactStarted = (_, other) => {
        const otherId = (other.parent as any).element?.querySelector('h1')?.innerText || other.parent.id;
        addLog(`Begin: ${otherId}`);
    isColliding = true;
        onCollisionBegin?.();
    };

    collider.event.collider.contactEnded = (_, other) => {
        const otherId = (other.parent as any).element?.querySelector('h1')?.innerText || other.parent.id;
        addLog(`End: ${otherId}`);
    isColliding = false;
        onCollisionEnd?.();
    };
  }));

  onDestroy(() => {
    if (object) object.destroy(false);
  });
</script>

<Drag 
  {initialX} 
  {initialY}
  bind:object
  onDragStart={() => isDragging = true}
  onDragEnd={() => isDragging = false}
>
  <div
    bind:this={element}
    class={`collision-box card ${isDragging ? 'float' : ''}`}
    class:colliding={isColliding}
    style="width: {width}px; height: {height}px;"
  >
    <div class="box-header">
      <h1>{title}</h1>
    </div>
    <div class="box-content">
      {#each logs as log}
          <p class="log-entry">{log}</p>
      {/each}
    </div>
  </div>
</Drag>

<style>
  .collision-box {
    position: absolute;
    cursor: grab;
    user-select: none;
    touch-action: none;
    padding: 0;
    display: flex;
    flex-direction: column;
    border: 2px solid black;
    transition: border-color 0.2s;
    overflow: hidden;
  }

  .collision-box.colliding {
    border-color: red;
  }
  
  .collision-box:active {
    cursor: grabbing;
  }

  .box-header {
      padding: 10px;
      background-color: rgba(0,0,0,0.05);
      border-bottom: 1px solid rgba(0,0,0,0.1);
  }

  h1 {
      font-size: 14px;
      font-weight: 800;
      margin: 0;
  }

  .box-content {
      flex: 1;
      padding: 10px;
      overflow: hidden;
      font-size: 10px;
      font-family: monospace;
  }

  .log-entry {
      margin: 2px 0;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
  }
</style>
