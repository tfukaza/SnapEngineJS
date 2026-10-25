"use client";
import { mountObject } from "@snap-engine/core/internal";

import {
  useObject,
  useClientLayoutEffect,
} from "@snap-engine/core/internal/react";
import {
  forwardRef,
  useCallback,
  useContext,
  useEffect,
  useImperativeHandle,
  useRef,
  type CSSProperties,
  type ReactNode,
} from "react";
import {
  ConnectorMirror,
  type ConnectorRules,
  type ConnectorCallbacks,
  type ConnectorSurfaceStrategy,
  type SnapLineMetadata,
} from "@snap-engine/snapline";
import { useSnapEngine } from "@snap-engine/core/react";
import { NodeMirrorContext } from "./Node";

export interface ConnectorProps {
  /** Stable domain identity; minted when omitted (supply for persistence). */
  id?: string;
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
  connectorObject?: ConnectorMirror | null;
  data?: Record<string, string>;
}

export interface ConnectorRef {
  object(): ConnectorMirror | null;
}

/** Binds an owned or adopted connector mirror to one framework-rendered input root. */
export const Connector = forwardRef<ConnectorRef, ConnectorProps>(
  (
    {
      id,
      className = "",
      name,
      style,
      metadata = {},
      callbacks = {},
      edgePan = true,
      rules,
      surfaceStrategies = [],
      children,
      colliderRadius,
      connectorObject = null,
      data = {},
    },
    ref,
  ) => {
    const engine = useSnapEngine();
    const nodeObject = useContext(NodeMirrorContext);
    if (!nodeObject) {
      throw new Error("<Connector> must be rendered inside <Node>.");
    }

    const ownsConnectorRef = useRef(connectorObject == null);
    const elementRef = useRef<HTMLElement | SVGElement | null>(null);
    const parent = nodeObject;
    const connector = useObject(
      () =>
        connectorObject ??
        new ConnectorMirror(engine, parent, {
          id,
          name,
          rules,
          metadata,
          callbacks,
          edgePan,
          surfaceStrategies,
          colliderRadius,
        }),
    );
    useClientLayoutEffect(
      () =>
        mountObject(
          connector,
          nodeObject,
          () => {
            if (connector.engine !== engine)
              throw new Error(
                "The supplied Connector belongs to another Engine.",
              );
            if (!connectorObject) parent.addConnectorObject(connector);
            connector.bindElement(elementRef.current);
            connector.hydrate();
            return () => {
              connector.bindElement(null);
            };
          },
          ownsConnectorRef.current,
          elementRef.current,
        ),
      [connector, nodeObject],
    );

    useImperativeHandle(ref, () => ({
      object: () => connector,
    }));

    useEffect(() => {
      if (!connector) return;
      connector.updateConfig({
        rules,
        metadata,
        callbacks,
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

    const bindConnectorElement = useCallback(
      (element: HTMLElement | SVGElement | null) => {
        elementRef.current = element;
        connector.bindElement(element);
      },
      [connector],
    );

    if (children) {
      return children({ ref: bindConnectorElement });
    }

    return (
      <div
        ref={bindConnectorElement}
        data-snapline-name={name}
        data-snapline-type="connector"
        {...Object.fromEntries(
          Object.entries(data).map(([key, value]) => [`data-${key}`, value]),
        )}
        className={`connector ${(rules?.maxOutgoing ?? "unlimited") !== 0 ? "right" : "left"} ${className}`.trim()}
        style={{
          background: "#4f46e5",
          border: "2px solid #ffffff",
          borderRadius: 999,
          boxShadow: "0 1px 3px rgba(15, 23, 42, 0.25)",
          cursor: "crosshair",
          height: 14,
          pointerEvents: "auto",
          width: 14,
          ...style,
        }}
      />
    );
  },
);
