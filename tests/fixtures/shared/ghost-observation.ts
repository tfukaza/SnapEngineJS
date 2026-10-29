import { Item } from "@snap-engine/snapsort";
import type { Engine } from "@snap-engine/core";

/** Observes public active membership while a live ghost receives new presentation snapshots. */
export function observeGhostMembership(engine: Engine) {
  const ghost = engine.query
    .all(Item)
    .find((item) => item.element?.classList.contains("snapsort-ghost"));
  if (!ghost) throw new Error("Expected an active framework ghost.");
  let active = true;
  const observation = { changes: 0, stop: () => {} };
  observation.stop = engine.query.subscribe(Item, (items) => {
    const next = items.includes(ghost);
    if (next !== active) observation.changes++;
    active = next;
  });
  return observation;
}
