import type { BaseObject } from "./object";
import type { CameraEventCallbacks } from "./camera";
import { createInputCallbacks, type InputEventCallbacks } from "./input";
import { createEventCallbackProxy } from "./util";
import { inputEventServices, setObjectCameraCallback } from "./runtime-events";

export interface DomEventCallbacks {
  bound: null | (() => void);
  resized: null | (() => void);
}

/** Public callback slots; lifecycle connection remains owned by BaseObject. */
export interface ObjectEventCallbacks {
  readonly camera: CameraEventCallbacks;
  readonly global: InputEventCallbacks;
  readonly input: InputEventCallbacks;
  readonly dom: DomEventCallbacks;
}

/** Binds object callbacks and connects their private active-lifetime registrations. */
export class ObjectEvents {
  readonly callbacks: ObjectEventCallbacks;
  #connected = false;
  #object: BaseObject;
  #global: InputEventCallbacks;
  #camera: CameraEventCallbacks = { viewChanged: null };
  constructor(object: BaseObject) {
    this.#object = object;
    const camera = new Proxy(this.#camera, {
      set: (
        _,
        name: keyof CameraEventCallbacks,
        value: (() => void) | null,
      ) => {
        const callback = value?.bind(this.#object) ?? null;
        this.#camera[name] = callback;
        if (this.#connected) {
          if (callback)
            setObjectCameraCallback(
              this.#object.engine,
              this.#object.id,
              callback,
            );
          else
            setObjectCameraCallback(this.#object.engine, this.#object.id, null);
        }
        return true;
      },
    });
    this.#global = createInputCallbacks();
    const global = new Proxy(this.#global, {
      set: (_, prop: any, value: CallableFunction | null) => {
        if (value == null) {
          if (this.#connected)
            inputEventServices(this.#object.engine.input).unsubscribe(
              prop,
              this.#object.id,
            );
          Object.assign(this.#global, { [prop]: null });
        } else {
          const callback = (value as any).bind(this.#object);
          if (this.#connected)
            inputEventServices(this.#object.engine.input).subscribe(
              prop,
              this.#object.id,
              callback,
              this.#object.engine,
            );
          Object.assign(this.#global, { [prop]: callback });
        }
        return true;
      },
    });
    const inputCallbacks = createInputCallbacks();
    const input = createEventCallbackProxy<BaseObject, InputEventCallbacks>(
      this.#object,
      inputCallbacks,
      null,
      (callback) => this.#object.engine.runCallback(callback, "input"),
    );
    const domCallbacks: DomEventCallbacks = {
      bound: null,
      resized: null,
    };
    const dom = createEventCallbackProxy<BaseObject, DomEventCallbacks>(
      this.#object,
      domCallbacks,
      null,
      (callback) => this.#object.engine.runCallback(callback, "object.dom"),
    );
    this.callbacks = {
      camera,
      global,
      input,
      dom,
    };
  }

  /** Installs configured global handlers only for the active lifetime. */
  connect(): () => void {
    const input = this.#object.engine.input;
    this.#connected = true;
    if (this.#camera.viewChanged)
      setObjectCameraCallback(
        this.#object.engine,
        this.#object.id,
        this.#camera.viewChanged,
      );
    const subscribe = <K extends keyof InputEventCallbacks>(name: K) => {
      const callback = this.#global[name];
      if (callback)
        inputEventServices(input).subscribe(
          name,
          this.#object.id,
          callback,
          this.#object.engine,
        );
    };
    for (const name of Object.keys(this.#global))
      subscribe(name as keyof InputEventCallbacks);
    return () => {
      this.#connected = false;
      setObjectCameraCallback(this.#object.engine, this.#object.id, null);
      for (const name of Object.keys(this.#global))
        inputEventServices(input).unsubscribe(
          name as keyof InputEventCallbacks,
          this.#object.id,
        );
    };
  }
}
