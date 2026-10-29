import type { Engine } from "@snap-engine/core";
import { Item } from "@snap-engine/snapsort";

/** Reads active ordinary card identities through the public engine query. */
export function activeCardIds(engine: Engine): string[] {
  return engine.query
    .all(Item)
    .filter((item) => ["a", "b", "c", "d", "e", "f"].includes(item.itemId))
    .map((item) => item.itemId)
    .sort();
}
