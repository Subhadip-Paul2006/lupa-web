import { useEffect, useSyncExternalStore } from "react";
import type { Probe } from "@lupa/core";
import { api } from "./lupa";

/**
 * Every class name of an application, for the Classes tab and the breadcrumb.
 * The server answers /classes with at most 30 names that contain the text asked for, so the list is read by narrowing the text:
 * a prefix that comes back full is asked again with one more character. Names found along the way are added at once, so the tree
 * grows while it is read. Nothing here reads captured values.
 */
interface Entry { names: Set<string>; capped?: boolean; done: boolean; started: boolean; version: number }
const entries = new Map<string, Entry>();
const subs = new Set<() => void>();
const entry = (app: string): Entry => { let e = entries.get(app); if (!e) { e = { names: new Set(), done: false, started: false, version: 0 }; entries.set(app, e); } return e; };
const notify = () => subs.forEach((cb) => cb());

const CAP = 30;
const ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789_$".split("");
const MAX_REQUESTS = 700;
const PARALLEL = 12;

/** Adds names the page learned some other way (a watch, a recent class, the class on screen). */
export function addClasses(app: string, names: string[]): void {
  const e = entry(app);
  let changed = false;
  for (const n of names) if (n && !e.names.has(n)) { e.names.add(n); changed = true; }
  if (changed) { e.version++; notify(); }
}

const asString = (item: unknown): string => (typeof item === "string" ? item : String((item as { name?: string })?.name ?? ""));

async function read(app: string, seeds: string[]): Promise<void> {
  const e = entry(app);
  const queue = [...new Set(seeds.map((s) => s.toLowerCase()).filter((s) => s.length >= 2))];
  const seen = new Set(queue);
  let asked = 0;
  const worker = async () => {
    for (;;) {
      const q = queue.shift();
      if (q === undefined || asked >= MAX_REQUESTS) return;
      asked++;
      let list: unknown[] = [];
      try { list = await api.get<unknown[]>("/classes?app=" + encodeURIComponent(app) + "&q=" + encodeURIComponent(q)); } catch { list = []; }
      const names = list.map(asString).filter(Boolean);
      addClasses(app, names);
      if (names.length >= CAP && q.length < 90) {
        // A full answer holds only the first 30 names that contain q. Each package segment it shows is asked for whole ("com.booqi.salon."), and
        // after a package boundary the letters that can still hide more segments are asked for: the server sorts the names, so every name that
        // sorts before the last one is already here and only the letters from the last one's on are tried.
        for (const name of names) {
          const at = name.toLowerCase().indexOf(q);
          if (at < 0) continue;
          const rest = name.slice(at + q.length);
          const dot = rest.indexOf(".");
          if (dot > 0) { const next = q + rest.slice(0, dot).toLowerCase() + "."; if (!seen.has(next)) { seen.add(next); queue.push(next); } }
        }
        if (q.endsWith(".")) {
          const last = names.reduce((a, c) => (c > a ? c : a), "");
          const at = last.toLowerCase().indexOf(q);
          const t = at >= 0 ? last[at + q.length] : undefined;
          for (const ch of ALPHABET) {
            if (ch === ".") continue;
            if (t !== undefined && Math.max(ch.charCodeAt(0), ch.toUpperCase().charCodeAt(0)) < t.charCodeAt(0)) continue;
            const next = q + ch;
            if (!seen.has(next)) { seen.add(next); queue.push(next); }
          }
        }
      }
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));
  e.capped = asked >= MAX_REQUESTS && queue.length > 0;
  e.done = true; e.version++; notify();
}

/** Starts reading the class list of an application once per page visit. `seeds` are texts that start the names ("com."). */
export function ensureClasses(app: string, seeds: string[]): void {
  const e = entry(app);
  if (e.started || !app) return;
  e.started = true;
  const roots = new Set<string>(seeds.filter(Boolean).map((s) => s.toLowerCase()));
  for (const r of ["com.", "org.", "net.", "io.", "dev."]) roots.add(r);
  void read(app, [...roots]);
}

export const isCapped = (app: string): boolean => !!entry(app).capped;
export const isComplete = (app: string): boolean => entry(app).done;

const empty: string[] = [];
const snapshots = new Map<string, { version: number; list: string[] }>();
/** All class names known for an application, sorted. A new array only when something was added. */
export function classList(app: string): string[] {
  const e = entries.get(app);
  if (!e) return empty;
  const snap = snapshots.get(app);
  if (snap && snap.version === e.version) return snap.list;
  const list = [...e.names].sort((a, b) => a.localeCompare(b));
  snapshots.set(app, { version: e.version, list });
  return list;
}
const subscribe = (cb: () => void) => { subs.add(cb); return () => { subs.delete(cb); }; };

/** The class names of an application (the list grows while it is being read) and whether it is complete. Reading starts only when `read` is true. */
export function useClasses(app: string, probes: Probe[], extra: string[] = [], read = true): { names: string[]; done: boolean } {
  const names = useSyncExternalStore(subscribe, () => classList(app));
  const done = useSyncExternalStore(subscribe, () => isComplete(app));
  // The packages of the classes that are known make the first questions: each is small, so most of the list arrives in a few answers.
  const seedKey = [...new Set(probes.filter((p) => p.app === app && p.class.includes(".")).flatMap((p) => [p.class.split(".")[0] + ".", p.class.slice(0, p.class.lastIndexOf(".") + 1)]))].slice(0, 120).join("|");
  useEffect(() => {
    if (!app) return;
    addClasses(app, [...probes.filter((p) => p.app === app).map((p) => p.class), ...extra]);
  }, [app, probes, extra.join(",")]);
  useEffect(() => { if (app && read) ensureClasses(app, seedKey ? seedKey.split("|") : []); }, [app, read, seedKey]);
  return { names, done };
}

/** The package that every class shares ("com.booqi"), without the class name. Empty when they share nothing. */
export function commonRoot(names: string[]): string {
  let root: string[] | null = null;
  for (const n of names) {
    const parts = n.split(".").slice(0, -1);
    if (root === null) { root = parts; continue; }
    let i = 0;
    while (i < root.length && i < parts.length && root[i] === parts[i]) i++;
    root = root.slice(0, i);
    if (root.length === 0) break;
  }
  return (root ?? []).join(".");
}

/** The shared root of what is known now (used by pages that only show one class). */
export function rootOf(app: string): string { return commonRoot(classList(app)); }

/** The shared root of an application as a hook: the heading of a class shows the package without it. Taken from the classes known so far (watches, the class on screen, what the Classes tab has read). */
export function useRoot(app: string, className?: string, probes: Probe[] = []): string {
  const names = useSyncExternalStore(subscribe, () => classList(app));
  useEffect(() => {
    if (!app) return;
    addClasses(app, [...(className ? [className] : []), ...probes.filter((p) => p.app === app).map((p) => p.class)]);
  }, [app, className, probes]);
  return names.length >= 2 ? commonRoot(names) : "";
}
