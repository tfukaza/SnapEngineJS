import type {
  ConnectorAnchor,
  ConnectorGeometrySnapshot,
  ConnectorSurfaceStrategy,
  LineRecord,
  SavedLineGeometry,
} from "@snap-engine/snapline";

export type GraphBox = {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
};
export type Operation = "+" | "−" | "×" | "÷";

/** Projects toward a peer onto a rectangle's boundary in world coordinates. */
export function boundary(
  box: Pick<GraphBox, "x" | "y" | "width" | "height">,
  toward: { x: number; y: number },
): ConnectorAnchor {
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const dx = toward.x - cx;
  const dy = toward.y - cy;
  const scale = Math.min(
    box.width / 2 / Math.max(Math.abs(dx), 0.001),
    box.height / 2 / Math.max(Math.abs(dy), 0.001),
  );
  const horizontal = Math.abs(dx) / box.width >= Math.abs(dy) / box.height;
  return {
    x: cx + dx * scale,
    y: cy + dy * scale,
    normal: horizontal
      ? { x: dx < 0 ? -1 : 1, y: 0 }
      : { x: 0, y: dy < 0 ? -1 : 1 },
  };
}

/** Uses the parent node's bounds for connections that can land anywhere along its rim. */
export function borderSurface(): ConnectorSurfaceStrategy {
  return {
    targetHitTest: ({ geometry, position }) => {
      const anchor = boundaryFromGeometry(geometry, position);
      const distance = Math.hypot(position.x - anchor.x, position.y - anchor.y);
      return distance <= 18 ? { anchor, distance } : null;
    },
    resolveAnchor: ({ geometry, peerGeometry, position }) =>
      boundaryFromGeometry(geometry, peerGeometry?.center ?? position),
  };
}

/** Converts connector bounds into the rectangle format used by the shared projection. */
function boundaryFromGeometry(
  geometry: ConnectorGeometrySnapshot,
  toward: { x: number; y: number },
): ConnectorAnchor {
  return boundary(
    {
      x: geometry.left,
      y: geometry.top,
      width: geometry.width,
      height: geometry.height,
    },
    toward,
  );
}

/** Saves deterministic initial wire anchors for the server-rendered graph. */
export function savedWires(
  lines: readonly LineRecord[],
  anchors: Record<string, ConnectorAnchor>,
): SavedLineGeometry[] {
  return lines.flatMap((line) => {
    if (line.toConnectorId === null) return [];
    const start = anchors[line.fromConnectorId];
    const end = anchors[line.toConnectorId];
    if (!start || !end) return [];
    return [
      {
        lineId: line.id,
        fromConnectorId: line.fromConnectorId,
        toConnectorId: line.toConnectorId,
        start,
        end,
      },
    ];
  });
}

/** Evaluates only values connected to both operation inputs and the result input. */
export function calculate(
  lines: readonly LineRecord[],
  drafts: Record<string, string>,
  operation: Operation,
): string {
  const resultConnected = lines.some(
    (line) =>
      line.fromConnectorId === "math:out" && line.toConnectorId === "result:in",
  );
  if (!resultConnected) return "Connect result";
  const values: number[] = [];
  for (const port of ["math:a", "math:b"]) {
    const source = lines.find(
      (line) => line.toConnectorId === port,
    )?.fromConnectorId;
    if (!source) return "Connect inputs";
    const draft = drafts[source];
    if (
      draft == null ||
      draft.trim() === "" ||
      !Number.isFinite(Number(draft))
    ) {
      return "Enter a number";
    }
    values.push(Number(draft));
  }
  const [a, b] = values;
  if (operation === "÷" && b === 0) return "Cannot divide by zero";
  let value = a + b;
  if (operation === "−") value = a - b;
  if (operation === "×") value = a * b;
  if (operation === "÷") value = a / b;
  if (!Number.isFinite(value)) return "Result out of range";
  return String(Number(value.toPrecision(10)));
}
