import type { ContainerCallbacks, SortChange } from "@snap-engine/snapsort";

type SortCallbacks = Pick<
  ContainerCallbacks,
  "onItemMove" | "onItemRemove" | "onItemSwap" | "onGhostChange"
>;

/** Connects explicit sortable mutations to the demo's application-owned state. */
export function sortTreeCallbacks(
  apply: (event: SortChange) => void,
): SortCallbacks {
  return {
    onItemMove: apply,
    onItemRemove: apply,
    onItemSwap: apply,
    onGhostChange: apply,
  };
}
