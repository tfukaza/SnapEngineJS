<script lang="ts">
  import { observeActivation } from "@snap-engine/core/internal";
  import { getRuntimeParent } from "@snap-engine/core/internal/svelte";
  const runtimeParent = getRuntimeParent();

  import { getContext, onMount, onDestroy } from "svelte";
  import { CircleCollider } from "@snap-engine/core/collision";
  import type { Engine } from "@snap-engine/core";
  import type { ElementObject } from "@snap-engine/core";
  import Drag from "../../lib/Drag.svelte";

  let { 
    title = "Circle", 
    initialX = 0, 
    initialY = 0, 
    radius = 50,
    onCollisionBegin = null,
    onCollisionEnd = null
  } = $props<{
    title?: string;
    initialX?: number;
    initialY?: number;
    radius?: number;
    onCollisionBegin?: (() => void) | null;
    onCollisionEnd?: (() => void) | null;
  }>();

  // Convert radius to width/height to match box
  let width = radius * 2;
  let height = radius * 2;

  let element: HTMLElement;
  let engine: Engine = getContext("engine");
  let object: ElementObject | undefined = $state(undefined);
  let collider: CircleCollider;

  let isDragging = $state(false);
  let isColliding = $state(false);

  onMount(() => observeActivation(runtimeParent, () => {


    // Ensure global select array exists
    if (!engine.global?.data.select) {
        engine.global!.data.select = [];
    }

    if (!object) return;
    
    // Add circle collider at center
    collider = new CircleCollider(engine, object, radius, radius, radius);
    object.addCollider(collider);

    // Collision events
    collider.event.collider.contactStarted = () => {
    isColliding = true;
        onCollisionBegin?.();
    };

    collider.event.collider.contactEnded = () => {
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
    aria-label={title}
  >
    <!-- Content removed to keep DOM size equal to collider size -->
  </div>
</Drag>

<style>
  .collision-box {
    position: absolute;
    cursor: grab;
    user-select: none;
    touch-action: none;
    padding: 0px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    border: 2px solid black;
    border-radius: 50%;
    transition: border-color 0.2s;
    overflow: hidden;
  }
  
  .collision-box:active {
    cursor: grabbing;
  }

  .collision-box.colliding {
    border-color: red;
  }
</style>

