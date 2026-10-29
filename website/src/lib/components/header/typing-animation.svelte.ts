/** Drives one reversible decorative text reveal; its component owns disposal. */
export class TypingAnimation {
  #characters = $state(0);
  #active = $state(false);
  #target = 0;
  #frame: number | null = null;
  #nextStep = 0;
  #started = false;
  #disposed = false;
  #immediate = false;
  #delay: number;

  /** Seeds visible text and the first reveal delay without acquiring browser resources. */
  constructor(delay = 0, initialCharacters = 0) {
    this.#characters = initialCharacters;
    this.#target = initialCharacters;
    this.#started = initialCharacters > 0;
    this.#delay = delay;
  }

  get characters(): number {
    return this.#characters;
  }

  get active(): boolean {
    return this.#active;
  }

  /** Retargets from the current character count, preserving partial typing on reversal. */
  set target(characters: number) {
    if (this.#disposed || characters === this.#target) return;
    this.#target = characters;
    if (this.#immediate) {
      this.#characters = characters;
      this.#stop();
      return;
    }
    if (characters === this.#characters) {
      this.#stop();
      return;
    }
    const delay = this.#started ? 0 : this.#delay;
    this.#started = true;
    this.#nextStep = performance.now() + delay;
    this.#active = delay === 0;
    if (this.#frame === null) this.#frame = requestAnimationFrame(this.#step);
  }

  /** Snaps to the requested text and releases frame work when reduced motion is enabled. */
  set immediate(value: boolean) {
    this.#immediate = value;
    if (value) {
      this.#characters = this.#target;
      this.#stop();
    }
  }

  /** Releases the current frame and prevents work from restarting after unmount. */
  dispose(): void {
    this.#disposed = true;
    this.#stop();
  }

  /** Advances at character boundaries, catching up naturally after a delayed browser frame. */
  #step = (timestamp: number): void => {
    this.#frame = null;
    if (timestamp >= this.#nextStep) {
      const direction = Math.sign(this.#target - this.#characters);
      const interval = 17;
      const elapsedSteps =
        Math.floor((timestamp - this.#nextStep) / interval) + 1;
      const remaining = Math.abs(this.#target - this.#characters);
      this.#characters += direction * Math.min(elapsedSteps, remaining);
      this.#nextStep += elapsedSteps * interval;
      this.#active = this.#characters !== this.#target;
    }
    if (this.#characters !== this.#target) {
      this.#frame = requestAnimationFrame(this.#step);
    }
  };

  /** Ends frame ownership without changing the visible character count. */
  #stop(): void {
    if (this.#frame !== null) cancelAnimationFrame(this.#frame);
    this.#frame = null;
    this.#active = false;
  }
}
