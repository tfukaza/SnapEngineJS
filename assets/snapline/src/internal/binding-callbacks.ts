/** Replaces a binding-owned callback dictionary without retaining removed props. */
export function replaceCallbacks<T extends object>(target: T, source: T): void {
  for (const key of Object.keys(target) as Array<keyof T>) delete target[key];
  Object.assign(target, source);
}
