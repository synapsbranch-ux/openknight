import type { TimeControlId } from "../shared/game";
import { activeGameOf, createMatch, type Fail } from "./games";

// In-memory queue: fine for a single replica. Games themselves live in PostgreSQL.
interface Entry { userId: string; socketId: string; tc: TimeControlId; rating: number; since: number }
const queue = new Map<string, Entry>(); // keyed by userId => no duplicate entries
const MAX_WAIT_MS = 10 * 60_000;

export type Joined = { ok: true; matched: false } | { ok: true; matched: true; gameId: string } | Fail;

export async function joinQueue(e: Omit<Entry, "since">): Promise<Joined> {
  const current = await activeGameOf(e.userId);
  if (current) return { ok: false, error: "in_game", message: "You already have a game in progress.", gameId: current };
  queue.delete(e.userId); // re-joining replaces the previous entry
  // closest rating among players waiting for the same time control; ties go to the longest wait
  let best: Entry | undefined;
  for (const o of queue.values()) {
    if (o.tc !== e.tc || o.userId === e.userId) continue;
    if (!best || Math.abs(o.rating - e.rating) < Math.abs(best.rating - e.rating)) best = o;
  }
  if (!best) {
    queue.set(e.userId, { ...e, since: Date.now() });
    return { ok: true, matched: false };
  }
  queue.delete(best.userId);
  const res = await createMatch(e.userId, best.userId, e.tc);
  if (!res.ok) {
    queue.set(best.userId, best);
    return res;
  }
  onMatch?.([e.userId, best.userId], res.id);
  return { ok: true, matched: true, gameId: res.id };
}

export const leaveQueue = (userId: string) => queue.delete(userId);
export const leaveQueueBySocket = (socketId: string) => {
  for (const [uid, e] of queue) if (e.socketId === socketId) queue.delete(uid);
};

let onMatch: ((userIds: string[], gameId: string) => void) | undefined;
export const setMatchListener = (fn: typeof onMatch) => (onMatch = fn);

/** Drop entries that waited too long; returns their user ids so clients can be told. */
export function sweepQueue(): string[] {
  const dropped: string[] = [];
  for (const [uid, e] of queue) {
    if (Date.now() - e.since > MAX_WAIT_MS) {
      queue.delete(uid);
      dropped.push(uid);
    }
  }
  return dropped;
}
