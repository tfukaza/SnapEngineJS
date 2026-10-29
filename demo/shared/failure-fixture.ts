import { observeActivation } from "@snap-engine/core/internal";
import { drag } from "@snap-engine/core/gestures";
import { BaseObject, ElementObject, type Engine } from "@snap-engine/core";
import { AnimationObject, AnimationGroup } from "@snap-engine/core/animation";

export type FailureSource = "stage" | "frame" | "drag" | "animation";
export const intentionalFailure = "Intentional engine failure";

/** Arms a terminal error through a supported runtime entry point. */
export function armFailure(engine: Engine, source: FailureSource): void {
  if (source === "animation") {
    const animation = new AnimationObject(
      engine.containerElement,
      { opacity: [1, 1] },
      {
        duration: 30,
        finish: async () => {
          throw new Error(intentionalFailure);
        },
      },
    );
    const group = new AnimationGroup();
    group.add(animation);
    const owner = new BaseObject(engine);
    owner.hydrate();
    owner.addAnimation(group);
    group.play();
  } else if (source === "stage") {
    const owner = new BaseObject(engine);
    owner.hydrate();
    owner.schedule(
      async () => {
        throw new Error(intentionalFailure);
      },
      { stage: "WRITE_2" },
    );
  } else if (source === "frame") {
    engine.frameController.callbacks[Symbol("frame update")] = { callback: () => {
      throw new Error(intentionalFailure);
    } };
  } else {
    engine.input.use(drag());
    let updates = 0;
    engine.event.global.drag = () => {
      // Keep capture active across native events before testing crash cleanup.
      if (++updates === 2) throw new Error(intentionalFailure);
    };
  }
}

/** Adds real input ownership and frame work, leaving DOM reconciliation to the caller. */
export function mountFailureProbe(
  engine: Engine,
  element: HTMLElement,
  onFrame: () => void,
  onPointer: () => void,
): () => void {
  return observeActivation(engine, () => {
    const object = new ElementObject(engine);
    object.element = element;
    object.event.input.pointerDown = onPointer;
    object.hydrate();
    const frameCallbacks = engine.frameController.callbacks;
const frameCallbackKey = Symbol("frame update");
frameCallbacks[frameCallbackKey] = { callback: onFrame };
const unsubscribe = () => { frameCallbacks[frameCallbackKey] = null; };
    return () => { unsubscribe(); object.destroy(false); };
  });
}

/** Leaves a real stage pending and arms an independent native keyboard failure. */
export function armPendingStageFailure(
  engine: Engine,
  onStarted: () => void,
): void {
  engine.event.global.keyDown = () => {
    throw new Error(intentionalFailure);
  };
  const owner = new BaseObject(engine);
  owner.hydrate();
  owner.schedule(
    () => {
      onStarted();
      return new Promise<void>(() => {});
    },
    { stage: "READ_1" },
  );
}
