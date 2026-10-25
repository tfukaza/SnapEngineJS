"use client";
import {
  forwardRef,
  useImperativeHandle,
  useRef,
  useSyncExternalStore,
  type ComponentType,
  type ReactNode,
} from "react";
import {
  useRuntimeParent,
  useClientLayoutEffect,
} from "@snap-engine/core/internal/react";
import type {
  CanonicalGraphSnapshot,
  ControlledGraphHandle,
  ControlledGraphCallbacks,
  LineRenderEntry,
  SavedLineGeometry,
} from "@snap-engine/snapline";
import { observeActivation } from "@snap-engine/core/internal";
import { LinePresentation } from "../internal/line-presentation";
import { useSnapEngine } from "@snap-engine/core/react";
import { Line } from "./Line";

export interface ControlledGraphProps extends ControlledGraphCallbacks {
  children?: ReactNode;
  initialGraph?: CanonicalGraphSnapshot;
  initialLineGeometry?: readonly SavedLineGeometry[];
  lineComponent?: ComponentType<{ line: LineRenderEntry }>;
  resolveLineComponent?: (
    line: LineRenderEntry,
  ) => ComponentType<{ line: LineRenderEntry }> | null | undefined;
}

/** Owns the graph's retained line layer and attaches its controlled topology bridge in the browser. */
export const ControlledGraph = forwardRef<
  ControlledGraphHandle,
  ControlledGraphProps
>(function ControlledGraph(
  {
    children,
    initialGraph = { lines: [] },
    initialLineGeometry = [],
    lineComponent: DefaultLine = Line,
    resolveLineComponent,
    onLineChangeRequest,
    onDiagnosticsChanged,
  },
  ref,
) {
  const engine = useSnapEngine();
  const parent = useRuntimeParent();
  const projectionRef = useRef<LinePresentation | null>(null);
  if (!projectionRef.current)
    projectionRef.current = new LinePresentation(
      initialGraph,
      initialLineGeometry,
    );
  const presentation = projectionRef.current;
  const latest = useRef({ onLineChangeRequest, onDiagnosticsChanged });
  latest.current = { onLineChangeRequest, onDiagnosticsChanged };
  const release = useRef<(() => void) | null>(null);
  useClientLayoutEffect(() => {
    release.current = observeActivation(parent, () =>
      presentation.attach(engine, {
        onLineChangeRequest: (request) =>
          latest.current.onLineChangeRequest(request),
        onDiagnosticsChanged: (diagnostics) =>
          latest.current.onDiagnosticsChanged?.(diagnostics),
      }),
    );
    return () => {
      release.current?.();
      release.current = null;
    };
  }, [engine, parent, presentation]);
  const entries = useSyncExternalStore(
    presentation.subscribe,
    () => presentation.entries,
    () => presentation.entries,
  );
  useImperativeHandle(
    ref,
    () => ({
      setCanonicalGraph: (snapshot) => presentation.setCanonicalGraph(snapshot),
      flush: () => presentation.flush(),
      dispose: () => release.current?.(),
    }),
    [presentation],
  );
  return (
    <>
      {entries.map((line) => {
        const Renderer = resolveLineComponent?.(line) ?? DefaultLine;
        return <Renderer key={line.id} line={line} />;
      })}
      {children}
    </>
  );
});
