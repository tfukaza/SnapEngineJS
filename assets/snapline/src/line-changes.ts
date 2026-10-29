import type { LineConnectEvent, LineEndpoints, LineRemoveEvent } from "./types";

type ConnectedLine<T> = T extends unknown
  ? Omit<T, keyof LineEndpoints> & LineEndpoints
  : never;

/** Applies one accepted connection without recreating unaffected application records. */
export function applyLineConnect<
  T extends {
    id: string;
    fromConnectorId: string;
    toConnectorId: string | null;
  },
>(
  lines: readonly T[],
  event: Pick<LineConnectEvent, "lineId" | "nextEndpoints" | "displacedLines">,
): readonly (T | ConnectedLine<T>)[] {
  const displaced = new Set(event.displacedLines.map((line) => line.id));
  let changed = false;
  const result: (T | ConnectedLine<T>)[] = [];
  for (const line of lines) {
    if (displaced.has(line.id)) {
      changed = true;
      continue;
    }
    if (
      line.id === event.lineId &&
      (line.fromConnectorId !== event.nextEndpoints.fromConnectorId ||
        line.toConnectorId !== event.nextEndpoints.toConnectorId)
    ) {
      result.push({ ...line, ...event.nextEndpoints });
      changed = true;
    } else {
      result.push(line);
    }
  }
  return changed ? result : lines;
}

/** Removes exactly the requested IDs while retaining every surviving record. */
export function applyLineRemove<T extends { id: string }>(
  lines: readonly T[],
  event: Pick<LineRemoveEvent, "lines">,
): readonly T[] {
  const removed = new Set(event.lines.map((line) => line.id));
  const result = lines.filter((line) => !removed.has(line.id));
  return result.length === lines.length ? lines : result;
}
