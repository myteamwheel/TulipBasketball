import { setTimeout as delay } from "node:timers/promises";

function isConnectionPressure(error: unknown): boolean {
  return error instanceof Error && /\bEMAXCONN\b|max client connections|too many (?:clients|connections)/i.test(error.message);
}

/** Retry only the idempotent refresh integrity check during brief pool pressure. */
export async function retryDatabasePressure<T>(operation: () => Promise<T>, wait: (ms: number) => Promise<unknown> = delay): Promise<T> {
  const delays = [400, 1200];
  for (const ms of delays) {
    try { return await operation(); }
    catch (error) {
      if (!isConnectionPressure(error)) throw error;
      await wait(ms);
    }
  }
  return operation();
}
