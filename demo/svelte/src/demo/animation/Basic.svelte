<script lang="ts">
  import { observeActivation } from "@snap-engine/core/internal";
  import { getRuntimeParent } from "@snap-engine/core/internal/svelte";
  const runtimeParent = getRuntimeParent();

  import type {Engine} from "@snap-engine/core";
  import { getContext, onMount, onDestroy } from "svelte";
  import { ElementObject } from "@snap-engine/core";
  import { AnimationObject } from "@snap-engine/core/animation";
  import Exhibit from "./Exhibit.svelte";
  import type { ExhibitProps } from "./Exhibit.svelte";
  
  let engine:Engine = getContext("engine");
  let object:ElementObject = new ElementObject(engine, null);
  let props:ExhibitProps = {};

  onMount(() => observeActivation(runtimeParent, () => {
object.hydrate();

    const anim = new AnimationObject(
      object.element,
      {
        transform: [
          "translate(0px, 0px)", 
          "translate(100px, 0px)", 
          "translate(100px, 50px)", 
          "translate(-100px, -50px)",
          "translate(-100px, 0px)",
          "translate(0px, 0px)"
        ],
      },
      {
        duration: 3000,
        easing: "ease-in-out",
        persist: true,
      },
    );
    object.addAnimation(anim);
    anim.play();

    props.play = () => anim.play();
    props.pause = () => anim.pause();
    props.reverse = () => anim.reverse();
    props.cancel = () => anim.cancel();
  }));

  onDestroy(() => {
    if (object.latestAnimation) {
      object.latestAnimation.cancel();
    }
    object.destroy(false);
  });
</script>

<Exhibit {props} >
  <div class="circle" bind:this={object.element} style="top: 50%; left: 50%; position: absolute;"></div>
</Exhibit>

  <style lang="scss">
    .circle {
      width: 32px;
      height: 32px;
      border: 1px solid black;
      border-radius: 0;
      background-color: white;
      box-sizing: border-box;
    }
  
  </style>
  
