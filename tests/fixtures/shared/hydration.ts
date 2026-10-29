/** Captures server-owned nodes before any framework attaches client behavior. */
export function captureHydrationTargets(): void {
  Object.assign(window, {
    beforeHydration: document.querySelector('[data-snapline-type="node"]'),
    beforePath: document.querySelector('[data-snapline-part="line-path"]'),
    beforePathData: document
      .querySelector('[data-snapline-part="line-path"]')
      ?.getAttribute("d"),
  });
}
