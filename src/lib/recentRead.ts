/** Share an in-flight public read and reuse its result briefly within this server instance. */
export function recentRead<T>(load: () => Promise<T>, maxAgeMs: number): () => Promise<T> {
  let pending: Promise<T> | undefined;
  let expiresAt = 0;
  return () => {
    if (pending && Date.now() < expiresAt) return pending;
    expiresAt = Infinity;
    pending = Promise.resolve().then(load).then(result => {
      expiresAt = Date.now() + maxAgeMs;
      return result;
    }, error => {
      pending = undefined;
      expiresAt = 0;
      throw error;
    });
    return pending;
  };
}
