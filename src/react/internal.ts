"use client";
import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
} from "react";
import type { RuntimeParent } from "../internal";
import { useSnapEngine } from "./Engine";

export const RuntimeParentContext = createContext<RuntimeParent | null>(null);
export const useClientLayoutEffect =
  typeof window === "undefined" ? useEffect : useLayoutEffect;

/** Returns the actual enclosing object, including during server rendering. @internal */
export function useRuntimeParent(): RuntimeParent {
  const engine = useSnapEngine();
  return useContext(RuntimeParentContext) ?? engine;
}

/** Constructs local inert state once without acquiring runtime resources. @internal */
export function useObject<T>(create: () => T): T {
  const reference = useRef<{ value: T } | null>(null);
  if (!reference.current) reference.current = { value: create() };
  return reference.current.value;
}
