import type { LineRecord } from "@snap-engine/snapline";
import { Line } from "@snap-engine/snapline/react";

/** Changes presentation props while retaining one keyed Line component. */
export function AppLine({ line }: { line: LineRecord }) {
  const payload = line.payload;
  const execution = typeof payload === "object" && payload !== null && "kind" in payload && payload.kind === "execution";
  return <Line {...line} pathStyle={execution ? { stroke: "#f97316" } : undefined} showArrow={!execution} />;
}
