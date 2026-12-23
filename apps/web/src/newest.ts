import type { Probe } from "@lupa/core";

/** What was last seen of each watch's number of captures, kept while the page is open. */
const known = new Map<string, { hits: number; time: string | null }>();

/**
 * When the newest value of each watch came in, as far as this page saw it: the moment the number of captures went up.
 * Nothing is read from the server for this: every read of captured values is written to History, and a list of
 * 100 watches would fill it. A watch that already had captures when the page opened has no time until its next capture.
 */
export function newestSeen(list: Probe[], now: number = Date.now()): Record<string, string> {
  const out: Record<string, string> = {};
  for (const p of list) {
    const before = known.get(p.id);
    if (!before) known.set(p.id, { hits: p.hits, time: null });
    else if (p.hits > before.hits) known.set(p.id, { hits: p.hits, time: new Date(now).toISOString() });
    else if (p.hits < before.hits) known.set(p.id, { hits: p.hits, time: null });
    const now2 = known.get(p.id);
    if (now2?.time) out[p.id] = now2.time;
  }
  return out;
}
