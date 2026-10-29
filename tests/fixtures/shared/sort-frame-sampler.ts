export interface CardFrame {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  visible: boolean;
  retained: boolean;
}

/** Samples retained user-visible card geometry until the caller observes completion. */
export function sampleCards() {
  const host = document.querySelector("[data-testid=scenario-list]")!;
  const selector = "[data-snapsort-item-id]";
  const original = new Map(
    Array.from(host.querySelectorAll<HTMLElement>(selector), (element) => [
      element.dataset.snapsortItemId!,
      element,
    ]),
  );
  const frames: CardFrame[][] = [];
  let frame = 0;
  const sample = () => {
    frames.push(
      Array.from(original, ([id, element]) => {
        const box = element.getBoundingClientRect();
        return {
          id,
          x: box.x,
          y: box.y,
          width: box.width,
          height: box.height,
          visible:
            element.isConnected &&
            element.checkVisibility({
              checkOpacity: true,
              checkVisibilityCSS: true,
            }) &&
            box.width > 0 &&
            box.height > 0,
          retained:
            host.querySelector(`[data-snapsort-item-id="${id}"]`) === element,
        };
      }),
    );
    if (frames.length < 600) frame = requestAnimationFrame(sample);
  };
  sample();
  return {
    stop() {
      cancelAnimationFrame(frame);
      return frames;
    },
  };
}
