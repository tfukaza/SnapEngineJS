/**
 * Notifies each distinct handler once, in registration order. Framework props
 * may repeat the callback already installed on an adopted mirror.
 */
export function notifyDistinctHandlers<Event>(
  event: Event,
  ...handlers: Array<((event: Event) => unknown) | undefined>
): void {
  const invoked = new Set<(event: Event) => unknown>();
  for (const handler of handlers) {
    if (!handler || invoked.has(handler)) continue;
    invoked.add(handler);
    handler(event);
  }
}

/**
 * Evaluates distinct policy handlers in order and stops at the first veto.
 * Repeating the same handler through an adopted mirror and its props is harmless.
 */
export function distinctHandlersAllow<Event>(
  event: Event,
  ...handlers: Array<((event: Event) => boolean) | undefined>
): boolean {
  const evaluated = new Set<(event: Event) => boolean>();
  for (const handler of handlers) {
    if (!handler || evaluated.has(handler)) continue;
    evaluated.add(handler);
    if (handler(event) === false) return false;
  }
  return true;
}
