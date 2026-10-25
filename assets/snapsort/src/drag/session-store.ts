import type { Container } from "../container";
import type { DragSession, DragSessionController } from "./session";

type SessionEntry = { controller: DragSessionController; unsubscribe(): void };
const controllers = new WeakMap<Container, SessionEntry>();

/** @internal */
export function getDragSessionController(
  root: Container,
): DragSessionController | null {
  return controllers.get(root)?.controller ?? null;
}

/** @internal */
export function getDragSession(root: Container): DragSession | null {
  return getDragSessionController(root);
}

/** @internal Install the only active drag session for this root. */
export function installDragSession(
  root: Container,
  controller: DragSessionController,
): void {
  if (controllers.has(root)) {
    throw new Error("SnapSort: this root already has an active drag session.");
  }

  const signal = root.engine.frameController.signal;
  const retire = () => controller.retire();
  controllers.set(root, {
    controller,
    unsubscribe: () => signal.removeEventListener("abort", retire),
  });
  signal.addEventListener("abort", retire, { once: true });
}

/** @internal */
export function clearDragSession(
  root: Container,
  controller: DragSessionController,
): void {
  const entry = controllers.get(root);
  if (entry?.controller === controller) {
    entry.unsubscribe();
    controllers.delete(root);
  }
}
