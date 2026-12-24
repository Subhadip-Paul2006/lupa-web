import { useCallback, useMemo } from "react";
import type { Probe } from "@lupa/core";
import { newestWatch } from "@lupa/core";
import { describeClass, knownMethods } from "./describe";
import type { Method } from "./lupa";
import { MidName, PkgName, packageOf, simpleName } from "./names";
import { useKnown } from "./shared";
import { RailTree, type TreeItem } from "./RailTree";
import { countText, groupSentence, groupWatches, secondLine, shownPackage, watchDot, watchLabel, watchSentence, worstDot, type Dot } from "./railModel";

const HEAD = 54, ROW = 52;

export const Dot16 = ({ dot }: { dot: Dot }) => (
  <span className={"rdot " + dot} aria-hidden="true">
    <svg viewBox="0 0 16 16">
      {dot === "got" && <circle cx="8" cy="8" r="5.500" />}
      {dot === "wait" && <circle cx="8" cy="8" r="4.500" />}
      {dot === "bad" && <><rect x="2.500" y="2.500" width="11" height="11" rx="3" /><path d="M8 5.500v3.200M8 10.600v.100" /></>}
      {dot === "done" && <><circle cx="8" cy="8" r="5.700" /><path d="M5.400 8.200l1.800 1.800 3.400-3.800" /></>}
    </svg>
  </span>
);

interface Props {
  app: string;
  watches: Probe[];
  all: Probe[];
  probes: Probe[];
  me: string;
  root: string;
  className?: string;
  methods?: Method[];
  watchId?: string | null;
  newest: Record<string, string>;
  now: number;
  onOpen(className: string, watchId: string | null): void;
  onSlash(): void;
  closed: Record<string, boolean>;
  setClosed(next: Record<string, boolean>): void;
  redraw(): void;
  empty: string;
  phone: boolean;
}

/** The Watches tab: watches grouped by class. The class header stays at the top of the list while its group scrolls. */
export function RailWatches(props: Props) {
  const { app, watches, probes, me, root, className, methods, watchId, newest, now, onOpen, onSlash, closed, setClosed, redraw, empty, phone } = props;
  const known = useKnown();
  const groups = useMemo(() => groupWatches(watches), [watches]);
  const methodsOf = useCallback((c: string): Method[] | null | undefined => (c === className && methods ? methods : knownMethods(app, c)), [app, className, methods]);

  const items = useMemo(() => {
    const out: TreeItem[] = [];
    for (const g of groups) {
      const open = closed[g.name] !== true;
      const pkg = shownPackage(g.name, root);
      const simple = simpleName(g.name);
      const sentence = groupSentence(g.watches);
      const count = g.watches.length;
      const headKey = "c:" + g.name;
      const detail = { name: g.name, pkg: shownPackage(g.name, root) || packageOf(g.name), note: sentence, title: simple };
      const head = () => (
        <div className="rh">
          <button type="button" tabIndex={-1} className="rh-chev" data-toggle="1" aria-hidden="true"><svg viewBox="0 0 14 14"><path d={open ? "M3 5l4 4 4-4" : "M5 3l4 4-4 4"} /></svg></button>
          <span className="rh-names">
            <MidName name={simple} className="rh-name" />
            {pkg && <PkgName pkg={pkg} className="rh-pkg" />}
          </span>
          <span className="rh-count">{count}</span>
        </div>
      );
      out.push({
        key: headKey, h: pkg ? HEAD : phone ? 44 : 36, level: 1, group: true, expanded: open, selected: g.name === className && !watchId,
        label: simple + ", " + g.name + ", " + (count === 1 ? "1 watch" : count + " watches") + (sentence.includes(":") ? ". " + sentence.split(": ")[1] : ""),
        className: "rt-head", render: head, stuck: head,
        activate: () => onOpen(g.name, newestWatch(probes, app, g.name, me)),
        toggle: () => setClosed({ ...closed, [g.name]: open }),
        detail
      });
      if (!open) continue;
      for (const p of g.watches) {
        const ms = methodsOf(p.class);
        const label = watchLabel(p, ms);
        const c = countText(p);
        const second = secondLine(p, newest[p.id], now);
        const dot = watchDot(p);
        out.push({
          key: "w:" + p.id, h: ROW, level: 2, parent: headKey, selected: p.id === watchId,
          label: label + " in " + g.name + (c ? ", " + c : "") + (second ? ", " + second : "") + (p.createdBy && p.createdBy !== me ? ", started by " + p.createdBy : ""),
          className: "rt-row",
          render: () => (
            <>
              <Dot16 dot={dot} />
              <span className="rw-main">
                <span className="rw-l1"><b>{label}</b><span className="rw-count">{c}</span></span>
                <span className="rw-l2">{second}</span>
              </span>
            </>
          ),
          activate: () => onOpen(p.class, p.id),
          detail: { name: g.name, pkg: shownPackage(g.name, root) || packageOf(g.name), title: simple, note: watchSentence(p, ms, newest[p.id], now) }
        });
      }
    }
    return out;
  }, [groups, phone, closed, root, className, watchId, newest, now, methodsOf, probes, app, me, known]);

  // Only block watches can be a whole method, so only their classes are described, and only when their row is on screen.
  const onVisible = useCallback((shown: TreeItem[]) => {
    const wanted = new Set<string>();
    for (const it of shown) if (it.key.startsWith("w:")) {
      const p = watches.find((w) => w.id === it.key.slice(2));
      if (p && p.kind !== "exception" && p.endLine > p.line && knownMethods(app, p.class) === undefined) wanted.add(p.class);
    }
    for (const c of wanted) describeClass(app, c).then(() => redraw());
  }, [watches, app, redraw]);

  return <RailTree items={items} label="Watches by class" sticky onSlash={onSlash} onVisible={onVisible} empty={items.length === 0 ? <div className="rt-empty">{empty}</div> : null} />;
}

export { worstDot };
