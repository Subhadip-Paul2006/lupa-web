import { Guide, guideWanted } from "./Guide";
import { useEffect, useState } from "react";
import type { Probe } from "@lupa/core";
import { counted, kind, newestWatch, plural, shortClass, state, timeLeft, title } from "@lupa/core";
import { api, mem, type Me } from "./lupa";

interface Props {
  app: string;
  probes: Probe[];
  me: Me;
  onOpen(className: string, watchId: string | null): void;
  onAll(): void;
  onRequests(): void;
  onStop(probe: Probe): void;
}

export function recentClasses(app: string, probes: Probe[], me: string): string[] {
  let list: string[] = [];
  try { list = JSON.parse(mem.get("lupa.recent." + app) || "[]"); } catch { list = []; }
  for (const p of probes.filter((q) => q.app === app && q.createdBy === me).reverse()) if (!list.includes(p.class)) list.push(p.class);
  return list.slice(0, 6);
}
const recentKey = (app: string) => "lupa.recent." + app;
export function remember(app: string, className: string): void {
  try {
    const list = [className].concat((JSON.parse(mem.get(recentKey(app)) || "[]") as string[]).filter((n) => n !== className)).slice(0, 6);
    mem.set(recentKey(app), JSON.stringify(list));
  } catch { /* recent classes are a convenience */ }
}

export function Home({ app, probes, me, onOpen, onAll, onRequests, onStop }: Props) {
  const [find, setFind] = useState("");
  const [known, setKnown] = useState<string[]>([]);
  useEffect(() => {
    const slash = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey || (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable))) return;
      e.preventDefault(); document.getElementById("home-find")?.focus();
    };
    window.addEventListener("keydown", slash);
    return () => window.removeEventListener("keydown", slash);
  }, []);
  useEffect(() => {
    if (!app) return;
    api.get<({ name: string } | string)[]>("/classes?app=" + encodeURIComponent(app)).then((l) => setKnown(l.map((c) => (typeof c === "string" ? c : c.name)))).catch(() => setKnown([]));
  }, [app]);
  const here = probes.filter((p) => p.app === app);
  const mine = (p: Probe) => p.createdBy === me.name;
  let saved: string[] = [];
  try { saved = JSON.parse(mem.get(recentKey(app)) || "[]"); } catch { saved = []; }
  const recent = [...saved];
  for (const p of here.filter(mine).reverse()) if (!recent.includes(p.class)) recent.push(p.class);
  const names = recent.slice(0, 6);
  const matches = find.trim() ? known.filter((c) => c.toLowerCase().includes(find.trim().toLowerCase())).slice(0, 20) : [];
  const yours = here.filter(mine).reverse();
  const live = yours.filter((p) => !state(p).done);
  const ordered = live.concat(yours.filter((p) => state(p).done)).slice(0, 8);
  const capturing = here.filter((p) => state(p).key === "capturing").length;
  const people = new Set(here.map((p) => p.createdBy)).size;
  return (
    <div className="home">
      {guideWanted(probes, app, me.name) && <Guide at={1} />}
      <div className="hero">
        <h1>Which class do you <span>suspect?</span></h1>
        <div className="finder big">
          <input id="home-find" value={find} onChange={(e) => setFind(e.target.value)} autoComplete="off" spellCheck={false}
            placeholder="Type a class or a method, for example OrderService" aria-label="Search a class or a method" />
          <kbd>/</kbd>
          {matches.length > 0 && (
            <div className="palette">{matches.map((c) => <button type="button" key={c} onClick={() => { remember(app, c); onOpen(c, newestWatch(probes, app, c, me.name)); }}><b>{shortClass(c)}</b> <span className="mono">{c}</span></button>)}</div>
          )}
        </div>
        <p>Open its source, then select the lines to watch. No new build and no restart.</p>
      </div>
      <div className="cols">
        <div>
          <div className="ptitle"><span>Recently watched</span></div>
          {names.length === 0 && <div className="empty">Nothing yet. Search for a class above to open it.</div>}
          {names.map((name) => {
            const on = here.filter((p) => p.class === name);
            const own = on.filter(mine);
            return (
              <button type="button" key={name} className="clink" onClick={() => onOpen(name, newestWatch(probes, app, name, me.name))}>
                <span className="grow"><b>{shortClass(name)}</b><span className="mono">{name}</span>
                  <small>{on.length === 0 ? "no watches" : plural(on.length, "watch").replace("watchs", "watches") + (own.length ? ", " + own.length + " yours" : "")}</small></span>
              </button>
            );
          })}
        </div>
        <div className="wide">
          <div className="ptitle"><span>Your watches</span>{yours.length > 0 && <small>{live.length + " running, " + (yours.length - live.length) + " finished"}</small>}</div>
          {yours.length === 0 && <div className="empty">You are not watching anything. Open a class and select the lines you want to see.</div>}
          {ordered.map((p) => {
            const s = state(p);
            return (
              <div key={p.id} className={"wcard" + (s.done ? " done" : "")} onClick={() => { if (!s.done) onOpen(p.class, p.id); }}>
                <span className={"dot " + (s.done ? "off" : kind(p))} />
                <div className="grow"><b>{title(p)}</b><div className="mono">{s.say || s.done ? s.text : p.class}</div>
                  <div className="foot"><span>{s.word + ", " + counted(p) + (s.done ? "" : ", " + timeLeft(p))}</span>
                    {!s.done && <button type="button" className="small" disabled={!me.write} onClick={(e) => { e.stopPropagation(); onStop(p); }}>Stop</button>}</div></div>
              </div>
            );
          })}
          <button type="button" className="more" onClick={onAll}>{"See everyone's watches in " + (app || "this application") + ": " + plural(here.length, "watch").replace("watchs", "watches") + " from " + plural(people, "person").replace("persons", "people") + ", " + capturing + " capturing now"}</button>
          <button type="button" className="more" onClick={onRequests}>See the web requests this application served recently</button>
        </div>
      </div>
    </div>
  );
}
