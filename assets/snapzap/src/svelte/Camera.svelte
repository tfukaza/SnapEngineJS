<script lang="ts">
  import {
    getContext,
    onMount,
    setContext,
    type Snippet,
    untrack,
  } from "svelte";
  import { mountObject } from "@snap-engine/core/internal";
  import {
    getRuntimeParent,
    provideRuntimeParent,
  } from "@snap-engine/core/internal/svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import { CameraControl as CameraControlObject } from "@snap-engine/snapzap";
  import type {
    CameraEdgePanConfig,
    CameraWheelConfig,
    CameraPointerConfig,
  } from "@snap-engine/snapzap";
  import {
    Camera as CoreCamera,
    type CameraConfig,
    type Engine,
  } from "@snap-engine/core";

  type CameraProps = Omit<HTMLAttributes<HTMLDivElement>, "children"> & {
    children: Snippet;
    className?: string;
    zoomLock?: boolean;
    panLock?: boolean;
    /** Disable single-pointer panning while leaving pinch panning intact. */
    pointerPanLock?: boolean | "touch";
    /** Require ctrl/cmd for wheel zoom so unmodified scrolling pans the page. */
    wheelZoomModifier?: "none" | "ctrlOrMeta";
    /** Pan on unmodified wheel (trackpad two-finger scroll); ctrl/cmd wheel zooms. */
    wheelPan?: boolean;
    /** Multiplies wheel-zoom speed (default 1); trackpad pinch is scaled up further. */
    zoomSensitivity?: number;
    /** Multiplies wheel-pan speed (default 1 = 1:1 screen pixels), independent of zoom. */
    wheelPanSensitivity?: number;
    /** Which mouse button starts a pointer pan (default "left"). */
    panButton?: "left" | "middle" | "both";
    /** Wheel/trackpad behavior, grouped. Wins over the flat deprecated props. */
    wheel?: CameraWheelConfig;
    /** Pointer behavior, grouped. Wins over the flat deprecated props. */
    pointer?: CameraPointerConfig;
    /** Programmatic edge-pan behavior for drag owners such as SnapLine. */
    edgePan?: CameraEdgePanConfig;
    /** Options forwarded to the underlying Camera, e.g. zoomBounds and contentBounds. */
    cameraConfig?: CameraConfig;
    cameraControl?: CameraControlObject | null;
  };

  let {
    children,
    class: classValue = "",
    className = "",
    id = "snap-camera-control",
    zoomLock = false,
    panLock = false,
    pointerPanLock = false,
    wheelZoomModifier = "none",
    wheelPan = false,
    zoomSensitivity = 1,
    wheelPanSensitivity = 1,
    panButton = "left",
    wheel = undefined,
    pointer = undefined,
    edgePan = undefined,
    cameraConfig,
    cameraControl = $bindable<CameraControlObject | null>(null),
    style = "",
    ...divProps
  }: CameraProps = $props();

  const engine: Engine | null = getContext("engine");
  if (!engine) {
    throw new Error(
      "SnapEngine Svelte camera consumers must be rendered inside <Engine>.",
    );
  }

  const ownsCameraControl = cameraControl == null;
  const initialConfig = untrack(() => ({
    panLock,
    zoomLock,
    pointerPanLock,
    wheelZoomModifier,
    wheelPan,
    zoomSensitivity,
    wheelPanSensitivity,
    panButton,
    wheel,
    pointer,
    edgePan,
    camera: { ...cameraConfig },
  }));
  const initialTransform = CoreCamera.initialTransform(initialConfig.camera);
  const suppliedCamera = cameraControl;
  let cameraControlInstance = $state.raw<CameraControlObject | null>(null);

  const control =
    suppliedCamera ?? new CameraControlObject(engine, initialConfig);
  const runtimeParent = getRuntimeParent();
  let releaseBinding: (() => void) | undefined;

  /** Attaches the committed host once its runtime parent is active. */
  function mountBinding() {
    releaseBinding = mountObject(
      control,
      runtimeParent,
      () => {
        if (control.engine !== engine)
          throw new Error(
            "The injected CameraControl belongs to another Engine.",
          );
        control.element = cameraControlElement!;
        control.hydrate();
        cameraControlInstance = control;
        cameraControl = control;

        return () => {
          cameraControlInstance = null;
          cameraControl = null;
          control.detachElement();
        };
      },
      ownsCameraControl,
      cameraControlElement,
    );
    return () => {
      releaseBinding?.();
    };
  }
  setContext("cameraControl", control);
  provideRuntimeParent(control);

  let cameraControlElement: HTMLDivElement | null = null;
  const mergedClass = $derived(`${classValue} ${className}`.trim());
  const mergedStyle = $derived(
    `position:absolute;left:0;top:0;transform:${initialTransform};height:100%;transform-origin:0 0;user-select:none;width:100%;${style ?? ""}`,
  );

  $effect(() => {
    if (!cameraControlInstance) return;
    cameraControlInstance.config = {
      ...cameraControlInstance.config,
      panLock,
      zoomLock,
      pointerPanLock,
      wheelZoomModifier,
      wheelPan,
      zoomSensitivity,
      wheelPanSensitivity,
      panButton,
      wheel,
      pointer,
      edgePan,
    };
  });

  // Bounds often depend on measured layout, so keep applying them as they change.
  $effect(() => {
    if (!cameraConfig || !cameraControlInstance) return;
    cameraControlInstance.setCameraConfig(cameraConfig);
  });

  onMount(() => {
    mountBinding();
    return () => releaseBinding?.();
  });
</script>

<div
  {...divProps}
  {id}
  class={mergedClass || undefined}
  bind:this={cameraControlElement}
  style={mergedStyle}
>
  {@render children()}
</div>
