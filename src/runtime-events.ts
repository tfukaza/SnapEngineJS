import type {
  Engine,
  ContainerEventName,
  ContainerEventPayload,
} from "./engine";
import type {
  InputControl,
  InputChange,
  InputEventCallbacks,
  InputEventPayloadMap,
} from "./input";

type HydrationSource = (callback: () => void) => () => void;
type ContainerSource = (
  event: ContainerEventName,
  callback: (payload: ContainerEventPayload) => void,
  owner?: symbol,
) => () => void;
type CameraSource = (id: string, callback: (() => void) | null) => void;

interface InputEventServices {
  subscribe<Event extends keyof InputEventCallbacks>(
    event: Event,
    id: string,
    callback: (payload: InputEventPayloadMap[Event]) => void,
    engine: Engine | null,
  ): void;
  unsubscribe(event: keyof InputEventCallbacks, id: string): void;
  observe(callback: (change: InputChange) => void): () => void;
}

const hydrationSources = new WeakMap<object, HydrationSource>();
const containerSources = new WeakMap<Engine, ContainerSource>();
const cameraSources = new WeakMap<Engine, CameraSource>();
const inputServices = new WeakMap<InputControl, InputEventServices>();

/** Installs a private lifecycle source without adding methods to the public owner. */
export function installHydrationSource(
  owner: object,
  source: HydrationSource,
): void {
  hydrationSources.set(owner, source);
}

/** Observes runtime activation for framework bindings and dependent resources. @internal */
export function observeHydration(
  owner: object,
  callback: () => void,
): () => void {
  return hydrationSources.get(owner)!(callback);
}

/** Installs private container and camera observation owned by an Engine. */
export function installEngineEventSources(
  engine: Engine,
  container: ContainerSource,
  camera: CameraSource,
): void {
  containerSources.set(engine, container);
  cameraSources.set(engine, camera);
}

/** Observes container changes without occupying an application's named callback slot. @internal */
export function observeContainer(
  engine: Engine,
  event: ContainerEventName,
  callback: (payload: ContainerEventPayload) => void,
  owner?: symbol,
): () => void {
  return containerSources.get(engine)!(event, callback, owner);
}

/** Replaces an active object's camera observation, or releases it with null. */
export function setObjectCameraCallback(
  engine: Engine,
  id: string,
  callback: (() => void) | null,
): void {
  cameraSources.get(engine)!(id, callback);
}

/** Makes input's private registries available only to Core event and recognizer plumbing. */
export function installInputEventServices(
  input: InputControl,
  services: InputEventServices,
): void {
  inputServices.set(input, services);
}

/** Returns the private input services for an already constructed input owner. */
export function inputEventServices(input: InputControl): InputEventServices {
  return inputServices.get(input)!;
}
