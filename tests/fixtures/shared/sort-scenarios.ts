import { createSortEntries, createSortTree } from "@snap-engine/snapsort";

export const cardSizes: Record<string, { width: number; height: number }> = {
  a: { width: 80, height: 38 },
  b: { width: 130, height: 62 },
  c: { width: 90, height: 46 },
  d: { width: 110, height: 54 },
  e: { width: 70, height: 76 },
  f: { width: 140, height: 42 },
};

/** Creates stable application records for varied-size wrapped layout tests. */
export function createScenarioTree(wrapped: boolean) {
  return createSortTree(
    createSortEntries(
      wrapped ? ["a", "b", "c", "d", "e", "f"] : ["a", "b", "c", "d"],
      (value) => value,
    ),
  );
}
