"use client";
import { replaceCallbacks } from "../internal/binding-callbacks";
import { mountObject } from "@snap-engine/core/internal";

import {
  useObject,
  useClientLayoutEffect,
} from "@snap-engine/core/internal/react";
import {
  useContext,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import {
  ConnectorState,
  type ConnectorRules,
  type ConnectorCallbacks,
  type ConnectorSurfaceStrategy,
  type SnapLineMetadata,
} from "@snap-engine/snapline";
import { useSnapEngine } from "@snap-engine/core/react";
import { NodeStateContext } from "./Node";

const emptyCallbacks: ConnectorCallbacks = Object.freeze({});

export interface ConnectorProps {
  /** Required stable domain identity, unique across the enclosing graph. */
  id: string;
  className?: string;
  name: string;
  style?: CSSProperties;
  metadata?: SnapLineMetadata;
  callbacks?: ConnectorCallbacks;
  edgePan?: boolean;
  rules?: Partial<ConnectorRules>;
  surfaceStrategies?: readonly ConnectorSurfaceStrategy[];
  /**
   * Render a custom HTML or SVG connector root. Attach the supplied callback
   * ref to the one element that should receive pointer input.
   */
  children?: (bind: {
    ref: (element: HTMLElement | SVGElement | null) => void;
  }) => ReactNode;
  colliderRadius?: number;
  data?: Record<string, string>;
}

/** Binds a component-owned connector state to one framework-rendered input root. */
export function Connector({
  id,
  className = "",
  name,
  style,
  metadata = {},
  callbacks = emptyCallbacks,
  edgePan = true,
  rules,
  surfaceStrategies = [],
  children,
  colliderRadius,
  data = {},
}: ConnectorProps) {
  const engine = useSnapEngine();
  const nodeObject = useContext(NodeStateContext);
  if (!nodeObject) {
    throw new Error("<Connector> must be rendered inside <Node>.");
  }

  const identity = useRef(id).current;
  if (id !== identity)
    throw new Error(
      "Connector id cannot change after mount; remount with a new key.",
    );
  const callbackRecord = useRef<ConnectorCallbacks>({ ...callbacks }).current;
  useClientLayoutEffect(
    () => replaceCallbacks(callbackRecord, callbacks),
    [callbackRecord, callbacks],
  );
  const [element, setElement] = useState<HTMLElement | SVGElement | null>(null);
  const parent = nodeObject;
  const connector = useObject(
    () =>
      new ConnectorState(engine, parent, {
        id,
        name,
        rules,
        metadata,
        callbacks: callbackRecord,
        edgePan,
        surfaceStrategies,
        colliderRadius,
      }),
  );
  useClientLayoutEffect(() => {
    return mountObject(
      connector,
      nodeObject,
      () => {
        parent.addConnectorObject(connector);
        connector.bindElement(element);
        connector.hydrate();
        return () => {
          connector.bindElement(null);
        };
      },
      true,
      element,
    );
  }, [connector, nodeObject, element]);

  useEffect(() => {
    if (!connector) return;
    connector.updateConfig({
      rules,
      metadata,
      callbacks: callbackRecord,
      edgePan,
      surfaceStrategies,
      colliderRadius,
    });
  }, [
    callbacks,
    colliderRadius,
    connector,
    edgePan,
    metadata,
    rules,
    surfaceStrategies,
  ]);

  if (children) {
    return children({ ref: setElement });
  }

  return (
    <div
      ref={setElement}
      data-snapline-name={name}
      data-snapline-type="connector"
      data-snapline-part="connector-surface"
      {...Object.fromEntries(
        Object.entries(data).map(([key, value]) => [`data-${key}`, value]),
      )}
      className={`connector ${(rules?.maxOutgoing ?? "unlimited") !== 0 ? "right" : "left"} ${className}`.trim()}
      style={{
        pointerEvents: "auto",
        ...style,
      }}
    />
  );
}
