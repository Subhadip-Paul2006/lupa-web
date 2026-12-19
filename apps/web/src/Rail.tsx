import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Probe } from "@lupa/core";
import { newestSeen } from "./newest";
import type { Me, Method } from "./lupa";
import { useClasses, commonRoot } from "./classStore";
import { RailWatches } from "./RailWatches";
import { RailClasses } from "./RailClasses";
import { watchPhrase } from "./describe";
import { chipOf, watchLabel, type Chip } from "./railModel";

export interface RailProps {
  app: string;
  me: Me;
  probes: Probe[];
  /** The class on screen, if any. Its package is open in the Classes tab and its watches are selected in the Watches tab. */
  className?: string;
  /** What the application said about that class: its methods. They name a block that is a whole method ("Whole method process"). */
  methods?: Method[];
  /** The watch on screen, if any: it is selected in the list. */
  watchId?: string | null;
  /** A line on screen. Kept for the screens that pass it; the rail lists watches and classes, not methods. */
  activeLine?: number | null;
  onOpen(className: string, watchId: string | null): void;
  onAll(): void;
  /** Kept for the screens that pass it. */
  onMethod?(className: string, method: Method): void;
  /** The fold button, put at the right of the first title. */
  fold?: ReactNode;
  /** Narrow screens: the rail is a drawer (a bottom sheet on a phone) over the page. */
  drawer?: boolean;
}

/** The text of the Classes filter is set from outside (the breadcrumb of a class does it). */
export const CLASSES_FILTER_EVENT = "lupa:classes-filter";
/** Fills the Classes filter of the rail and shows that tab. Returns false when no rail is on screen to take it. */
export function fillClassesFilter(text: string): boolean {
  const detail = { text, handled: false };
  window.dispatchEvent(new CustomEvent(CLASSES_FILTER_EVENT, { detail }));
  return detail.handled;
}

type Tab = "watches" | "classes";
/** What the person set in the rail stays when the screen changes (the rail is drawn again on every screen). */
const kept: { tab: Tab; watchFilter: string; classFilter: string; chip: Chip; closed: Record<string, boolean>; toggled: Record<string, boolean> } = { tab: "watches", watchFilter: "", classFilter: "", chip: "all", closed: {}, toggled: {} };

const useTick = (ms: number) => {
  const [, set] = useState(0);
  useEffect(() => { const t = setInterval(() => set((n) => n + 1), ms); return () => clearInterval(t); }, [ms]);
};

function usePhone(): boolean {
  const [phone, set] = useState(() => window.innerWidth <= 700);
  useEffect(() => { const on = () => set(window.innerWidth <= 700); window.addEventListener("resize", on); return () => window.removeEventListener("resize", on); }, []);
  return phone;
}

const CHIPS: { key: Chip; label: string }[] = [{ key: "all", label: "All" }, { key: "values", label: "Values" }, { key: "waiting", label: "Waiting" }, { key: "problem", label: "Problem" }];

/** The left rail of Home, Code and the narrow-screen sheet: two tabs, "Watches" (grouped by class) and "Classes" (the packages). */
export function Rail(props: RailProps) {
  const { app, me, probes, className, methods, watchId, onOpen, onAll, fold, drawer } = props;
  useTick(5000);
  const [tab, setTabState] = useState<Tab>(kept.tab);
  const [watchFilter, setWatchFilterState] = useState(kept.watchFilter);
  const [classFilter, setClassFilterState] = useState(kept.classFilter);
  const [chip, setChipState] = useState<Chip>(kept.chip);
  const [closed, setClosedState] = useState(kept.closed);
  const [toggled, setToggledState] = useState(kept.toggled);
  const [, redraw] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const root0 = useRef<HTMLElement>(null);
  const phone = usePhone();
  const setTab = (t: Tab) => { kept.tab = t; setTabState(t); };
  const setWatchFilter = (v: string) => { kept.watchFilter = v; setWatchFilterState(v); };
  const setClassFilter = (v: string) => { kept.classFilter = v; setClassFilterState(v); };
  const setChip = (c: Chip) => { kept.chip = c; setChipState(c); };
  const setClosed = (v: Record<string, boolean>) => { kept.closed = v; setClosedState(v); };
  const setToggled = (v: Record<string, boolean>) => { kept.toggled = v; setToggledState(v); };

  const here = useMemo(() => probes.filter((p) => p.app === app), [probes, app]);
  const mineOnly = me.write;
  const scoped = useMemo(() => (mineOnly ? here.filter((p) => p.createdBy === me.name) : here), [here, mineOnly, me.name]);
  const extra = useMemo(() => (className ? [className] : []), [className]);
  const { names, done } = useClasses(app, probes, extra, tab === "classes");
  const root = useMemo(() => commonRoot(names), [names]);
  const newest = useMemo(() => newestSeen(scoped), [scoped]);

  const filter = tab === "watches" ? watchFilter : classFilter;
  const setFilter = tab === "watches" ? setWatchFilter : setClassFilter;

  // The breadcrumb of the open class asks for the Classes tab with a text in the filter.
  useEffect(() => {
    const on = (event: Event) => {
      const detail = (event as CustomEvent<{ text: string; handled: boolean }>).detail;
      if (!detail) return;
      detail.handled = true;
      setTab("classes"); setClassFilter(detail.text);
      setTimeout(() => input.current?.focus(), 0);
    };
    window.addEventListener(CLASSES_FILTER_EVENT, on);
    return () => window.removeEventListener(CLASSES_FILTER_EVENT, on);
  }, []);

  // Esc in the filter clears it; the next Esc goes back to the list. This runs before the Esc that closes the phone sheet.
  useEffect(() => {
    const on = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || document.activeElement !== input.current) return;
      event.stopImmediatePropagation(); event.preventDefault();
      if (input.current && input.current.value) { if (tab === "watches") setWatchFilter(""); else setClassFilter(""); }
      else root0.current?.querySelector<HTMLElement>('.rt-item[tabindex="0"], .rt-inner[tabindex="0"]')?.focus();
    };
    window.addEventListener("keydown", on, true);
    return () => window.removeEventListener("keydown", on, true);
  }, [tab]);

  const toList = () => root0.current?.querySelector<HTMLElement>('.rt-item[tabindex="0"], .rt-inner[tabindex="0"]')?.focus();
  const slash = useCallback(() => input.current?.focus(), []);
  const now = Date.now();

  if (!app) {
    // No program is connected: the words of the board Home-first-run.
    return (
      <nav className={"panel rail railx" + (drawer ? " drawer" : "")} aria-label="Watches and classes">
        {drawer && <div className="grabbar" aria-hidden="true" />}
        <div className="ptitle"><span>{me.write ? "Your watches" : "Watches"}</span>{fold}</div>
        <div className="railwatches"><div className="empty">None yet.</div></div>
        <hr className="railrule" />
        <div className="ptitle"><span>Classes</span></div>
        <div className="classtree"><div className="empty">The classes show here after you connect a program.</div></div>
      </nav>
    );
  }

  // The Watches tab: the text filter and the chips combine.
  const tokens = watchFilter.toLowerCase().split(/\s+/).filter(Boolean);
  const counts: Record<Chip, number> = { all: scoped.length, values: 0, waiting: 0, problem: 0 };
  for (const p of scoped) { const c = chipOf(p); if (c) counts[c]++; }
  const matchesText = (p: Probe): boolean => {
    if (tokens.length === 0) return true;
    const hay = (p.class + " line " + p.line + (p.endLine > p.line ? " lines " + p.line + " to " + p.endLine + " " + p.endLine : "") + " " + watchLabel(p, null) + " " + (p.label ?? "")).toLowerCase();
    return tokens.every((t) => hay.includes(t));
  };
  const visible = scoped.filter((p) => matchesText(p) && (chip === "all" || chipOf(p) === chip));
  const filtering = tokens.length > 0 || chip !== "all";
  const classesShown = new Set(visible.map((p) => p.class)).size;

  const noun = mineOnly ? "Your watches" : "Watches in " + app;
  const emptyWatches = scoped.length === 0
    ? (me.write ? "You are not watching anything. Open a class and click a line." : "Nobody is watching anything in this application.")
    : "No watch matches. Clear the filter or choose All.";

  return (
    <nav ref={root0} className={"panel rail railx" + (drawer ? " drawer" : "")} aria-label="Watches and classes">
      {drawer && <div className="grabbar" aria-hidden="true" />}
      <div className="rail-head">
        <h2 className="rail-title">{tab === "watches" ? noun : "Classes in " + app}{tab === "classes" && <small>{names.length.toLocaleString("en-GB")}</small>}</h2>
        {fold}
      </div>
      <div className="rail-tabs" role="tablist" aria-label="Rail">
        {(["watches", "classes"] as Tab[]).map((t) => (
          <button key={t} type="button" role="tab" id={"railtab-" + t} aria-selected={tab === t} aria-controls="railpanel" tabIndex={tab === t ? 0 : -1} className={tab === t ? "on" : ""}
            onClick={() => setTab(t)}
            onKeyDown={(e) => { if (e.key === "ArrowRight" || e.key === "ArrowLeft") { e.preventDefault(); const n: Tab = t === "watches" ? "classes" : "watches"; setTab(n); setTimeout(() => document.getElementById("railtab-" + n)?.focus(), 0); } }}>
            {t === "watches" ? "Watches" : "Classes"}
          </button>
        ))}
      </div>
      <div className="rail-filter">
        <input ref={input} type="text" autoComplete="off" spellCheck={false} aria-label={tab === "watches" ? "Filter watches by class or line" : "Filter classes by name or package"}
          placeholder={tab === "watches" ? "Filter by class or line" : "Filter by class or package"} value={filter}
          onChange={(e) => setFilter(e.target.value)}
          onKeyDown={(e) => { if (e.key === "ArrowDown") { e.preventDefault(); toList(); } }} />
        <kbd aria-hidden="true" data-tiny>/</kbd>
      </div>
      {tab === "watches" && (
        <div className="rail-chips" role="group" aria-label="Show watches that">
          {CHIPS.map((c) => (
            <button key={c.key} type="button" className={"rchip" + (chip === c.key ? " on" : "")} aria-pressed={chip === c.key} onClick={() => setChip(c.key)}>
              {c.label}<span className="rchip-n" data-tiny>{counts[c.key].toLocaleString("en-GB")}</span>
            </button>
          ))}
        </div>
      )}
      {tab === "watches" && (
        <p className="rt-result" role="status">
          {filtering ? visible.length.toLocaleString("en-GB") + " of " + scoped.length.toLocaleString("en-GB") + " watches in " + classesShown + (classesShown === 1 ? " class" : " classes") : scoped.length ? watchPhrase(scoped) + "." : " "}
          {!filtering && root && scoped.length > 0 && <span className="rt-root">{"Class names are shown without " + root + "."}</span>}
        </p>
      )}
      <div className="rail-panel" id="railpanel" role="tabpanel" aria-labelledby={"railtab-" + tab}>
        {tab === "watches" ? (
          <RailWatches app={app} watches={visible} all={here} probes={probes} me={me.name} root={root} className={className} methods={methods} watchId={watchId} newest={newest} now={now}
            onOpen={onOpen} onSlash={slash} closed={closed} setClosed={setClosed} redraw={() => redraw((n) => n + 1)} empty={emptyWatches} phone={phone} />
        ) : (
          <RailClasses app={app} names={names} done={done} watches={scoped} probes={probes} me={me.name} root={root} filter={classFilter} className={className}
            onOpen={onOpen} onSlash={slash} toggled={toggled} setToggled={setToggled} phone={phone} />
        )}
      </div>
      <button type="button" className="raillink" onClick={onAll}>{me.write ? "Everyone's watches, with Stop" : "All watches"} <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10h12M11 5l5 5-5 5" /></svg></button>
    </nav>
  );
}

