import { pointerPositionFromScreen, type Engine } from "@snap-engine/core";
import { CameraControl } from "@snap-engine/snapzap";
import { NodeState } from "@snap-engine/snapline";

/** Returns the active fixture runtime through its application-owned reference. */
function runtime(): Engine {
  return (window as unknown as { fixtureEngine: Engine }).fixtureEngine;
}

/** Copies the public view and the world coordinate below a screen position. */
export function cameraSnapshot(x: number, y: number) {
  const engine = runtime();
  const view = engine.query.get(CameraControl)!.view!;
  const position = pointerPositionFromScreen(engine.camera!, x, y);
  return { ...view, world: { x: position.x, y: position.y } };
}

/** Commits a known geometry edit, then replays the saved application snapshot. */
export async function replayGeometry() {
  const node = runtime()
    .query.all(NodeState)
    .find((node) => node.nodeId === "n1")!;
  const before = node.captureGeometry();
  const element = node.element!;
  const path = document.querySelector('[data-snapline-part="line-path"]')!;
  const originalPath = path.getAttribute("d");
  node.restoreGeometry({
    ...before,
    x: before.x + 70,
    y: before.y + 40,
    width: before.width! + 30,
  });
  await new Promise(requestAnimationFrame);
  await new Promise(requestAnimationFrame);
  const moved = node.captureGeometry();
  const movedPath = path.getAttribute("d");
  node.restoreGeometry(before);
  await new Promise(requestAnimationFrame);
  await new Promise(requestAnimationFrame);
  return {
    before,
    moved,
    restored: node.captureGeometry(),
    originalPath,
    movedPath,
    restoredPath: path.getAttribute("d"),
    sameNode: element === node.element,
    samePath:
      path === document.querySelector('[data-snapline-part="line-path"]'),
  };
}

/** Samples bounded geometry traffic for retained targets and transient blank frames. */
export async function sampleGeometryFrames() {
  const engine = runtime();
  const node = engine.query
    .all(NodeState)
    .find((node) => node.nodeId === "n1")!;
  const saved = node.captureGeometry();
  const custom = document.querySelector("[data-custom-line]")!;
  const path = document.querySelector('[data-snapline-part="line-path"]')!;
  let structuralChanges = 0;
  let blankFrames = 0;
  const paints = new Set<string | null>();
  const observer = new MutationObserver((records) => {
    structuralChanges += records.filter(
      (record) => record.type === "childList",
    ).length;
  });
  observer.observe(document.querySelector("#snap-canvas")!, {
    childList: true,
    subtree: true,
  });
  try {
    for (let frame = 0; frame < 60; frame++) {
      node.restoreGeometry({
        ...saved,
        x: saved.x + frame,
        y: saved.y + frame / 2,
      });
      await new Promise(requestAnimationFrame);
      const visible = (element: Element) => {
        const box = element.getBoundingClientRect();
        return (
          element.isConnected &&
          element.checkVisibility({
            checkOpacity: true,
            checkVisibilityCSS: true,
          }) &&
          box.width + box.height > 0
        );
      };
      if (!path.getAttribute("d") || !visible(path) || !visible(custom))
        blankFrames++;
      paints.add(custom.getAttribute("data-painted"));
    }
    return {
      structuralChanges,
      blankFrames,
      distinctPaints: paints.size,
      sameCustom: custom === document.querySelector("[data-custom-line]"),
      samePath:
        path === document.querySelector('[data-snapline-part="line-path"]'),
    };
  } finally {
    observer.disconnect();
    node.restoreGeometry(saved);
  }
}
