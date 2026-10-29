import type { GraphController } from "./controlled-graph";
import type { ConnectorState, NewLineEvent } from "./connector";
import type { LineState } from "./line";
import type { GeometryChangeEvent } from "./node";
import type { SavedLineGeometry } from "./line-presentation";

export type NodeId = string;
export type ConnectorId = string;
export type LineId = string;

/** Paints geometry into retained, consumer-owned elements. */
export type GeometryWriter<T> = (geometry: Readonly<T>) => void;
/** Reports invalidation before scheduled geometry work, leaving stage selection to subscribers. */
export type GeometryUpdateObserver<T> = (source: T) => void;

export interface ReconciliationError {
  code: "duplicate-id" | "capacity-exceeded" | "connection-rejected";
  lineId?: LineId;
  nodeId?: NodeId;
  connectorId?: ConnectorId;
  message: string;
  cause?: unknown;
}

/** A framework-mounted connection declaration; null targets exist only while drawing a new line. */
export interface LineRecord {
  id: LineId;
  fromConnectorId: ConnectorId;
  toConnectorId: ConnectorId | null;
  payload?: unknown;
}

export interface LineEndpoints {
  readonly fromConnectorId: ConnectorId;
  readonly toConnectorId: ConnectorId;
}

export interface LineInsertEvent {
  readonly graph: GraphController;
  readonly line: LineState;
  readonly lineId: LineId;
  readonly fromConnectorId: ConnectorId;
  readonly source: ConnectorState;
}

/** Reports one accepted connection, including every record displaced by capacity policy. */
export interface LineConnectEvent {
  readonly graph: GraphController;
  readonly line: LineState;
  readonly lineId: LineId;
  readonly previousEndpoints: LineEndpoints | null;
  readonly nextEndpoints: LineEndpoints;
  readonly displacedLines: readonly Readonly<LineRecord>[];
}

export interface GraphConnectionProposal extends LineConnectEvent {
  readonly source: ConnectorState;
  readonly target: ConnectorState;
  readonly phase: "candidate" | "drop";
}

export interface LineRemoveEvent {
  readonly graph: GraphController;
  readonly lines: readonly Readonly<LineRecord>[];
  readonly reason: "cancel" | "failed-drop" | "endpoint-removed";
}

/** Framework adapters finish structural reconciliation before returning from commit. */
export interface SnapLineAdapter {
  readonly commit: (change: () => void) => void;
}

export interface NodeGraphCallbacks {
  createLineId?: (event: NewLineEvent) => LineId;
  canConnect?: (proposal: GraphConnectionProposal) => boolean;
  onLineInsert?: (event: LineInsertEvent) => void;
  onLineConnect?: (event: LineConnectEvent) => void;
  onLineRemove?: (event: LineRemoveEvent) => void;
  onGeometryCommit?: (event: GeometryChangeEvent) => void;
  onDiagnosticsChanged?: (diagnostics: readonly ReconciliationError[]) => void;
}

export interface GraphConfig {
  readonly adapter: SnapLineAdapter;
  readonly callbacks?: NodeGraphCallbacks;
}

/** One-shot world position and optional authored, unscaled dimensions. */
export interface InitialNodeGeometry {
  readonly x: number;
  readonly y: number;
  readonly width?: number;
  readonly height?: number;
}

export interface GraphGeometrySnapshot {
  readonly nodes: readonly {
    readonly nodeId: NodeId;
    readonly geometry: Readonly<InitialNodeGeometry>;
  }[];
  readonly lines: readonly SavedLineGeometry[];
}
