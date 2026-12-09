/**
 * Keeps the latest reaction asked for while the face is hidden, so it plays when the face returns.
 * The wait must outlast the longest toast (7 s, "Timer concluído"), which is what hides the face.
 */
export const PENDING_TTL_MS = 12_000;

export function createReactionQueue(now: () => number = Date.now) {
  let pending: { name: string; at: number } | null = null;
  return {
    hold(name: string) {
      pending = { name, at: now() };
    },
    /** Returns the waiting reaction once, or null if there is none or it is too old. */
    take(): string | null {
      const p = pending;
      pending = null;
      return p && now() - p.at < PENDING_TTL_MS ? p.name : null;
    },
  };
}
