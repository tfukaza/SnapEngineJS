/** Reports arbitrary thrown values without allowing either diagnostic channel to interrupt cleanup. */
export function reportConsumerError(error: unknown): void {
  let reportedError: Error;
  try {
    reportedError =
      error instanceof Error
        ? error
        : new Error(String(error), { cause: error });
  } catch {
    reportedError = new Error("SnapEngine callback failed", { cause: error });
  }
  try {
    if (typeof globalThis.reportError === "function") {
      globalThis.reportError(reportedError);
      return;
    }
  } catch {
    // Try the fallback channel when the preferred reporter is unavailable or throws.
  }
  try {
    console.error(reportedError);
  } catch {
    // With no working diagnostic channel, cleanup must still continue.
  }
}

/** Releases an independent resource even when another finalizer has failed. */
export function releaseSafely(release: () => void): void {
  try {
    release();
  } catch (error) {
    reportConsumerError(error);
  }
}

/** Observes returned promises without joining their continuations to the current frame. */
export function observeRejection(
  result: unknown,
  onError: (error: unknown) => void,
): void {
  if (
    result !== null &&
    (typeof result === "object" || typeof result === "function") &&
    "then" in result &&
    typeof result.then === "function"
  ) {
    void Promise.resolve(result).catch(onError);
  }
}
