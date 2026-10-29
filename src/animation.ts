import type { Engine } from "./engine";
import { releaseSafely } from "./errors";
import { animationEngine, registerAnimationGroup } from "./object";

export type AnimationKeyframes = Record<
  string,
  PropertyIndexedKeyframes[string]
>;

const INITIAL_VARIABLE_CHANNEL_COUNT = 2;
const VARIABLE_CHANNEL_GROWTH_FACTOR = 2;
const VARIABLE_CHANNEL_PREFIX = "--snap-var-";

const registeredCustomProperties = new Set<string>();
const variableChannelPools = new WeakMap<Element, VariableChannelPool>();
let sharedAnimationTarget: HTMLDivElement | null = null;

interface VariableChannel {
  id: number;
  propertyName: string;
}

interface VariableChannelPool {
  channels: VariableChannel[];
  freeChannels: VariableChannel[];
}

interface CssPropertyRegistry {
  registerProperty?: (property: {
    name: string;
    syntax: string;
    inherits: boolean;
    initialValue: string;
  }) => void;
}

/** Keeps the fallback animation target mounted without affecting layout or input. */
function styleSharedAnimationTarget(target: HTMLElement) {
  target.style.position = "absolute";
  target.style.width = "0";
  target.style.height = "0";
  target.style.overflow = "hidden";
  target.style.opacity = "0";
  target.style.pointerEvents = "none";
}

/** Uses the engine container, or a shared hidden target for headless variable animation. */
function getSharedAnimationTarget(engine?: Engine): HTMLElement {
  if (engine?.containerElement) {
    return engine.containerElement;
  }

  if (!sharedAnimationTarget) {
    sharedAnimationTarget = document.createElement("div");
    styleSharedAnimationTarget(sharedAnimationTarget);
    document.body.appendChild(sharedAnimationTarget);
  }
  return sharedAnimationTarget;
}

/** Registers a numeric CSS channel once across all target-local pools. */
function registerNumericCustomProperty(name: string): void {
  if (registeredCustomProperties.has(name)) {
    return;
  }

  const css = globalThis.CSS as CssPropertyRegistry | undefined;
  if (!css?.registerProperty) {
    throw new Error(
      "CSS.registerProperty is required to animate custom variables.",
    );
  }

  try {
    css.registerProperty({
      name,
      syntax: "<number>",
      inherits: false,
      initialValue: "0",
    });
  } catch (error) {
    if ((error as { name?: string }).name !== "InvalidModificationError") {
      throw new Error(`Failed to register animation variable ${name}.`);
    }
  }

  registeredCustomProperties.add(name);
}

/** Returns the target-owned channel pool without retaining the target globally. */
function getVariableChannelPool(target: Element): VariableChannelPool {
  let pool = variableChannelPools.get(target);
  if (!pool) {
    pool = {
      channels: [],
      freeChannels: [],
    };
    variableChannelPools.set(target, pool);
  }
  return pool;
}

/** Registers one unused channel and adds it to the pool's available capacity. */
function createVariableChannel(pool: VariableChannelPool): VariableChannel {
  const id = pool.channels.length;
  const channel = {
    id,
    propertyName: `${VARIABLE_CHANNEL_PREFIX}${id}`,
  };
  registerNumericCustomProperty(channel.propertyName);
  pool.channels.push(channel);
  pool.freeChannels.unshift(channel);
  return channel;
}

/** Expands capacity geometrically until the requested number of new channels exists. */
function growVariableChannelPool(
  pool: VariableChannelPool,
  requiredFreeCount: number,
) {
  const currentCapacity = pool.channels.length;
  let nextCapacity =
    currentCapacity === 0 ? INITIAL_VARIABLE_CHANNEL_COUNT : currentCapacity;

  while (nextCapacity - currentCapacity < requiredFreeCount) {
    nextCapacity *= VARIABLE_CHANNEL_GROWTH_FACTOR;
  }

  while (pool.channels.length < nextCapacity) {
    createVariableChannel(pool);
  }
}

/** Reserves distinct channels on one element for the lifetime of an animation. */
function acquireVariableChannels(
  target: Element,
  count: number,
): VariableChannel[] {
  if (count === 0) {
    return [];
  }

  const pool = getVariableChannelPool(target);

  if (pool.freeChannels.length < count) {
    growVariableChannelPool(pool, count - pool.freeChannels.length);
  }

  const channels: VariableChannel[] = [];
  for (let i = 0; i < count; i++) {
    const channel = pool.freeChannels.pop();
    if (!channel) {
      throw new Error("Failed to acquire animation variable channel.");
    }
    channels.push(channel);
  }
  return channels;
}

/** Clears committed values before returning channels to their target's free pool. */
function releaseVariableChannels(target: Element, channels: VariableChannel[]) {
  const pool = getVariableChannelPool(target);
  const style = (target as Element & { style?: CSSStyleDeclaration }).style;
  for (const channel of channels) {
    // A pending successor may be sampled before its first browser animation
    // update, so it must never see the previous owner's terminal value.
    style?.removeProperty(channel.propertyName);
    pool.freeChannels.push(channel);
  }
}

export interface AnimationOptions {
  offset?: (number | string)[];
  easing?: string | string[];
  duration?: number | number[];
  delay?: number;
  tick?: (value: Record<string, number>) => void;
  start?: () => void;
  finish?: () => void;
  persist?: boolean;
}

export interface AnimationPlayback {
  play(): void;
  pause(): void;
  cancel(): void;
  reverse(): void;
  calculateFrame(currentTime: number): boolean;
  currentTime: number;
  progress: number;
  removalRequested: boolean;
}

interface NormalizedAnimationOptions {
  offset: number[];
  easing: string[];
  duration: number[];
  totalDuration: number;
  delay: number;
  tick?: (value: Record<string, number>) => void;
  start?: () => void;
  finish?: () => void;
  persist: boolean;
  hasExplicitOffset: boolean;
}

interface KeyframeBuildResult {
  cssKeyframe: PropertyIndexedKeyframes;
  variableProperties: Record<string, string>;
  variableChannels: VariableChannel[];
  hasVariable: boolean;
}

const DEFAULT_ANIMATION_OPTIONS = {
  duration: 1000,
  delay: 0,
  easing: "linear",
  persist: false,
} as const;

/** Returns the longest authored property timeline, counting scalars as one frame. */
function getKeyframeCount(keyframe: AnimationKeyframes): number {
  let count = 0;
  for (const value of Object.values(keyframe)) {
    count = Math.max(count, Array.isArray(value) ? value.length : 1);
  }
  return count;
}

/** Spreads authored frames evenly over normalized animation progress. */
function createDefaultOffsets(keyframeCount: number): number[] {
  if (keyframeCount <= 1) {
    return [0];
  }

  const offsets: number[] = [];
  for (let i = 0; i < keyframeCount; i++) {
    offsets.push(i / (keyframeCount - 1));
  }
  return offsets;
}

/** Parses a numeric or percentage keyframe offset into normalized progress. */
function normalizeOffset(offset: number | string): number {
  if (typeof offset === "number") {
    return offset;
  }

  const value = Number.parseFloat(offset);
  if (!Number.isFinite(value)) {
    throw new Error(`Invalid animation offset: ${offset}`);
  }
  return offset.trim().endsWith("%") ? value / 100 : value;
}

/** Copies an authored list or wraps a scalar without mutating caller-owned input. */
function normalizeList<T>(value: T | T[]): T[] {
  return Array.isArray(value) ? [...value] : [value];
}

/** Owns timing arrays and fills unspecified segment easings with the last easing. */
function normalizeAnimationOptions(
  keyframe: AnimationKeyframes,
  options: AnimationOptions,
): NormalizedAnimationOptions {
  const hasExplicitOffset = options.offset != null;
  const offset =
    options.offset?.map(normalizeOffset) ??
    createDefaultOffsets(getKeyframeCount(keyframe));
  const easing = normalizeList(
    options.easing ?? DEFAULT_ANIMATION_OPTIONS.easing,
  );
  const duration = normalizeList(
    options.duration ?? DEFAULT_ANIMATION_OPTIONS.duration,
  );
  const totalDuration = duration.reduce((sum, value) => sum + value, 0);
  const desiredEasingLength = Math.max(1, offset.length - 1);

  if (easing.length < desiredEasingLength) {
    const lastEasing =
      easing[easing.length - 1] ?? DEFAULT_ANIMATION_OPTIONS.easing;
    while (easing.length < desiredEasingLength) {
      easing.push(lastEasing);
    }
  }

  return {
    offset,
    easing,
    duration,
    totalDuration,
    delay: options.delay ?? DEFAULT_ANIMATION_OPTIONS.delay,
    tick: options.tick,
    start: options.start,
    finish: options.finish,
    persist: options.persist ?? DEFAULT_ANIMATION_OPTIONS.persist,
    hasExplicitOffset,
  };
}

/** Extends numeric variable frames using the final authored value. */
function normalizeVariableValues(
  value: PropertyIndexedKeyframes[string],
  length: number,
): number[] {
  const values = Array.isArray(value) ? value : [value];
  const numbers = values.map((entry) => Number(entry ?? 0));
  const last = numbers[numbers.length - 1] ?? 0;
  while (numbers.length < length) {
    numbers.push(last);
  }
  return numbers;
}

/**
 * Compiles authored CSS properties and dollar-prefixed variables into browser
 * keyframes. Reserved variable channels are released if compilation fails.
 */
function createKeyframeBuildResult(
  target: Element,
  keyframe: AnimationKeyframes,
  keyframeLength: number,
): KeyframeBuildResult {
  const cssKeyframe: AnimationKeyframes = {};
  const variableProperties: Record<string, string> = {};
  const variableEntries = Object.entries(keyframe).filter(([key]) =>
    key.startsWith("$"),
  );
  const variableChannels = acquireVariableChannels(
    target,
    variableEntries.length,
  );
  let variableIndex = 0;

  try {
    for (const [key, value] of Object.entries(keyframe)) {
      if (!key.startsWith("$")) {
        cssKeyframe[key] = value;
        continue;
      }

      const channel = variableChannels[variableIndex];
      variableIndex++;
      const values = normalizeVariableValues(value, keyframeLength);
      variableProperties[key] = channel.propertyName;
      cssKeyframe[channel.propertyName] = values.map(String);

      // The engine may sample a new animation before the browser updates its
      // pending effect, so publish the new channel's initial value immediately.
      const style = (target as Element & { style?: CSSStyleDeclaration }).style;
      style?.setProperty(channel.propertyName, String(values[0] ?? 0));
    }
  } catch (error) {
    releaseVariableChannels(target, variableChannels);
    throw error;
  }

  return {
    cssKeyframe: cssKeyframe as PropertyIndexedKeyframes,
    variableProperties,
    variableChannels,
    hasVariable: variableEntries.length > 0,
  };
}

/**
 * Wrapper around the Web Animations API with support for custom variables.
 *
 * Provides keyframe-based animations for CSS properties and custom variables (prefixed with $).
 * Custom variables are useful for animating non-CSS properties via the tick callback.
 *
 * Features:
 * - CSS options animations
 * - Custom variable animations (e.g., $value, $progress)
 * - Per-keyframe easing functions
 * - Callbacks on each frame and completion
 */
class AnimationObject implements AnimationPlayback {
  #target: Element;
  #engine: Engine | undefined;
  #options: NormalizedAnimationOptions;
  #variableProperties: Record<string, string>;
  #variableChannels: VariableChannel[];
  #animation: Animation;
  #hasVariable: boolean;
  removalRequested: boolean;

  constructor(
    target: Element | null,
    keyframe: AnimationKeyframes,
    options?: AnimationOptions,
    engine?: Engine,
  );
  constructor(
    target: Element | null,
    keyframe: AnimationKeyframes,
    options: AnimationOptions = {},
    engine?: Engine,
  ) {
    this.#engine = engine;
    this.#target = target ?? getSharedAnimationTarget(engine);
    this.#options = normalizeAnimationOptions(keyframe, options);

    const keyframeBuild = createKeyframeBuildResult(
      this.#target,
      keyframe,
      this.#options.offset.length,
    );
    const cssKeyframe = keyframeBuild.cssKeyframe;
    this.#variableProperties = keyframeBuild.variableProperties;
    this.#variableChannels = keyframeBuild.variableChannels;
    this.#hasVariable = keyframeBuild.hasVariable;

    try {
      if (this.#options.hasExplicitOffset) {
        cssKeyframe.offset = this.#options.offset;
      }

      const animationProperty: KeyframeEffectOptions = {
        delay: this.#options.delay,
        fill: "both",
      };

      if (this.#options.duration.length > 1) {
        cssKeyframe.duration = this.#options.duration;
      } else {
        animationProperty.duration = this.#options.duration[0];
      }

      if (this.#options.easing.length > 1) {
        cssKeyframe.easing = this.#options.easing;
      } else {
        animationProperty.easing = this.#options.easing[0];
      }

      this.#animation = new Animation(
        new KeyframeEffect(this.#target, cssKeyframe, animationProperty),
      );
    } catch (error) {
      this.#releaseVariableChannels();
      throw error;
    }
    this.removalRequested = false;
    this.#animation.onfinish = () => {
      this.#runCallback(() => {
        const result = this.#options.finish?.();
        this.#commitStyles();
        if (this.#options.persist) {
          this.#animation.pause();
        } else {
          this.#animation.cancel();
          this.#releaseVariableChannels();
          this.removalRequested = true;
        }
        return result;
      });
    };
  }

  /** Routes authored callbacks through their runtime owner when this animation has one. */
  #runCallback(callback: () => unknown): void {
    const engine = animationEngine(this) ?? this.#engine;
    if (engine) engine.runCallback(callback, "animation");
    else callback();
  }

  /** Pauses browser playback at its current time. */
  pause() {
    this.#animation.pause();
  }

  /** Starts browser playback and notifies the authored start callback. */
  play() {
    const engine = animationEngine(this) ?? this.#engine;
    if (engine && !engine.hydrated) return;
    this.#animation.play();
    this.#runCallback(() => this.#options.start?.());
  }

  /** Cancels playback and releases variable channels for another animation. */
  cancel() {
    this.#animation.cancel();
    this.#releaseVariableChannels();
    this.removalRequested = true;
  }

  /** Reverses browser playback from its current time. */
  reverse() {
    this.#animation.reverse();
  }

  /** Publishes current browser-computed variable values when the effect is active. */
  calculateFrame(_: number): boolean {
    const progress = this.#animation.effect!.getComputedTiming().progress;
    if (progress == null) {
      return false;
    }
    if (this.#hasVariable) {
      this.#runCallback(() => this.#options.tick?.(this.#readVariableValues()));
    } else {
      this.#runCallback(() => this.#options.tick?.({}));
    }
    return false;
  }

  /** Reads all numeric channels from one computed-style snapshot for this frame. */
  #readVariableValues(): Record<string, number> {
    const style = getComputedStyle(this.#target);
    const values: Record<string, number> = {};
    for (const [key, propertyName] of Object.entries(
      this.#variableProperties,
    )) {
      values[key] = Number(style.getPropertyValue(propertyName));
    }
    return values;
  }

  /** Preserves final styles when the browser can commit the effect's current state. */
  #commitStyles() {
    try {
      this.#animation.commitStyles();
    } catch {
      // Detached targets and inactive effects may reject commitStyles.
    }
  }

  /** Releases owned channels once, including cancellation and failed construction. */
  #releaseVariableChannels() {
    if (this.#variableChannels.length > 0) {
      releaseVariableChannels(this.#target, this.#variableChannels);
      this.#variableChannels = [];
    }
  }

  get currentTime(): number {
    return Number(this.#animation.currentTime ?? 0);
  }

  set currentTime(time: number) {
    this.#animation.currentTime = time;
  }

  get progress(): number {
    return this.#animation.effect!.getComputedTiming().progress ?? 0;
  }

  set progress(progress: number) {
    this.currentTime =
      (this.#options.totalDuration + this.#options.delay) * progress;
  }
}

/**
 * Groups animations for simultaneous playback control. Time and progress reads
 * come from the first member; writes are forwarded to every member.
 */
class AnimationGroup implements AnimationPlayback {
  #animations: AnimationPlayback[];

  removalRequested: boolean;

  constructor() {
    this.#animations = [];
    this.removalRequested = false;
  }

  /** Appends a member without changing its playback state. */
  add(animation: AnimationPlayback) {
    registerAnimationGroup(animation, this);
    this.#animations.push(animation);
  }

  /** Starts every member together in insertion order. */
  play() {
    for (const animation of this.#animations) {
      if (animationEngine(this)?.failure) return;
      animation.play();
    }
  }

  /** Pauses every member at its current playback time. */
  pause() {
    for (const animation of this.#animations) {
      animation.pause();
    }
  }

  /** Cancels every member and marks this group for removal from frame processing. */
  cancel() {
    for (const animation of this.#animations) {
      releaseSafely(() => animation.cancel());
    }
    this.removalRequested = true;
  }

  /** Reverses each member from its current playback position. */
  reverse() {
    for (const animation of this.#animations) {
      animation.reverse();
    }
  }

  /** Samples every member and reports whether any member requests frame-loop completion. */
  calculateFrame(currentTime: number): boolean {
    let result = false;
    for (const animation of this.#animations) {
      if (animationEngine(this)?.failure) return false;
      result = animation.calculateFrame(currentTime) || result;
    }
    return result;
  }

  get currentTime(): number {
    return this.#animations[0]?.currentTime ?? 0;
  }

  set currentTime(time: number) {
    for (const animation of this.#animations) {
      animation.currentTime = time;
    }
  }

  get progress(): number {
    return this.#animations[0]?.progress ?? 0;
  }

  set progress(progress: number) {
    for (const animation of this.#animations) {
      animation.progress = progress;
    }
  }
}

export { AnimationObject, AnimationGroup };
