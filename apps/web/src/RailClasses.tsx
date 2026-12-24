import { isCapped } from "./classStore";
import { useMemo, type ReactNode } from "react";
import type { Probe } from "@lupa/core";
import { newestWatch } from "@lupa/core";
import { MidName, packageOf, simpleName } from "./names";
import { RailTree, type TreeItem } from "./RailTree";
import { buildTree, groupSentence, shownPackage, splitMatch, worstDot, type PkgNode } from "./railModel";
import { Dot16 } from "./RailWatches";



const marked = (text: string, q: string): ReactNode => {
  const m = splitMatch(text, q);
  return m ? <>{m[0]}<mark>{m[1]}</mark>{m[2]}</> : text;
};

interface Props {
  app: string;
  names: string[];
  done: boolean;
  watches: Probe[];
  probes: Probe[];
  me: string;
  root: string;
  filter: string;
  className?: string;
  onOpen(className: string, watchId: string | null): void;
  onSlash(): void;
  /** Packages the person opened (true) or closed (false) by hand. */
  toggled: Record<string, boolean>;
  setToggled(next: Record<string, boolean>): void;
  phone: boolean;
}

/** The Classes tab: the packages of the application as a tree, with the classes that hold watches marked. */
export function RailClasses(props: Props) {
  const { app, names, done, watches, probes, me, root, filter, className, onOpen, onSlash, toggled, setToggled, phone } = props;
  const PKG = phone ? 44 : 34, CLS = phone ? 44 : 34, CLS_WIDE = 52;
  const q = filter.trim().toLowerCase();

  const matched = useMemo(() => (q ? names.filter((n) => n.toLowerCase().includes(q)) : names), [names, q]);
  const tree = useMemo(() => buildTree(matched, root), [matched, root]);
  const byClass = useMemo(() => { const m = new Map<string, Probe[]>(); for (const p of watches) { const l = m.get(p.class); if (l) l.push(p); else m.set(p.class, [p]); } return m; }, [watches]);
  const watchTotal = (n: PkgNode): number => n.classes.reduce((s, c) => s + (byClass.get(c)?.length ?? 0), 0) + n.children.reduce((s, c) => s + watchTotal(c), 0);
  const packagesWithMatch = useMemo(() => { const s = new Set<string>(); for (const n of matched) s.add(packageOf(n)); return s.size; }, [matched]);

  const holdsCurrent = (n: PkgNode): boolean => (className !== undefined && (n.classes.includes(className) || n.children.some(holdsCurrent)));
  const isOpen = (n: PkgNode): boolean => toggled[n.full] ?? (q ? true : holdsCurrent(n));

  const items = useMemo(() => {
    const out: TreeItem[] = [];
    const classRow = (name: string, depth: number, parent: string | undefined) => {
      const mine = byClass.get(name) ?? [];
      const dot = worstDot(mine);
      const simple = simpleName(name);
      const pkg = shownPackage(name, root) || packageOf(name);
      const wide = Boolean(q) && simple.toLowerCase().includes(q) && simple.length > 22;
      const sentence = mine.length ? groupSentence(mine) : "No watches on this class.";
      out.push({
        key: "k:" + name, h: wide ? CLS_WIDE : CLS, level: depth + 1, parent, selected: name === className, className: "rt-cls" + (wide ? " wide" : ""),
        label: simple + ", " + name + ", " + (mine.length === 0 ? "no watches" : mine.length === 1 ? "1 watch" : mine.length + " watches"),
        render: () => (
          <div className="rc" style={{ paddingLeft: 10 + 16 * depth }}>
            {dot ? <Dot16 dot={dot} /> : <span className="rc-dash" aria-hidden="true" />}
            {wide ? <span className="rc-name wrap">{marked(simple, q)}</span> : q && simple.toLowerCase().includes(q) ? <span className="rc-name">{marked(simple, q)}</span> : <MidName name={simple} className="rc-name" />}
            {mine.length > 0 && <span className="rc-count">{mine.length}</span>}
          </div>
        ),
        activate: () => onOpen(name, newestWatch(probes, app, name, me)),
        detail: { name, pkg, title: simple, note: sentence }
      });
    };
    const walk = (n: PkgNode, parent: string | undefined) => {
      const key = "p:" + n.full;
      const open = isOpen(n);
      const w = watchTotal(n);
      const toggle = () => setToggled({ ...toggled, [n.full]: !open });
      out.push({
        key, h: PKG, level: n.depth + 1, group: true, expanded: open, parent, className: "rt-pkg",
        label: "Package " + n.full + ", " + n.total + (n.total === 1 ? " class" : " classes") + (w ? ", " + (w === 1 ? "1 watch" : w + " watches") : ""),
        render: () => (
          <div className="rp" style={{ paddingLeft: 10 + 16 * n.depth }}>
            <button type="button" tabIndex={-1} className="rh-chev" data-toggle="1" aria-hidden="true"><svg viewBox="0 0 14 14"><path d={open ? "M3 5l4 4 4-4" : "M5 3l4 4-4 4"} /></svg></button>
            <span className="rp-name mono">{marked(n.label, q)}</span>
            <span className="rp-side">
              <span className="rp-tiny" data-tiny>{q ? n.total + " match" : n.total + (n.total === 1 ? " class" : " classes")}</span>
              {w > 0 && <span className="rp-tag" data-tiny>{w === 1 ? "1 watch" : w + " watches"}</span>}
            </span>
          </div>
        ),
        activate: toggle, toggle,
        detail: { name: n.full, pkg: "", title: n.full, note: n.total + (n.total === 1 ? " class" : " classes") + (w ? ", " + (w === 1 ? "1 watch" : w + " watches") : ", no watches") + "." }
      });
      if (!open) return;
      for (const c of n.children) walk(c, key);
      for (const c of n.classes) classRow(c, n.depth + 1, key);
    };
    for (const n of tree.nodes) walk(n, undefined);
    for (const c of tree.rootClasses) classRow(c, 0, undefined);
    return out;
  }, [tree, phone, byClass, toggled, className, q, root, probes, app, me]);

  const collapseAll = () => {
    const next: Record<string, boolean> = {};
    const mark = (n: PkgNode) => { next[n.full] = false; n.children.forEach(mark); };
    tree.nodes.forEach(mark);
    setToggled(next);
  };

  const empty = !done && names.length === 0 ? "Reading the classes of " + app + "…" : q ? "No class or package has “" + filter.trim() + "” in its name." : "No classes are known yet.";
  return (
    <>
      <div className="rc-meta">
        {root && <span className="rc-root">Package root <span className="mono">{root}</span></span>}
        <button type="button" className="linkbtn" onClick={collapseAll}>Collapse all</button>
      </div>
      {done && isCapped(app) && <p className="rt-result" role="status">{"Showing " + names.length.toLocaleString("en-GB") + " classes. This application has more than Lupa read; type a name to reach the rest."}</p>}
      {(q || !done) && (
        <p className="rt-result" role="status">
          {q ? matched.length + " of " + names.length + " classes match, in " + packagesWithMatch + (packagesWithMatch === 1 ? " package." : " packages.") : "Reading the classes… " + names.length + " found so far."}
        </p>
      )}
      <RailTree items={items} label="Classes by package" onSlash={onSlash} empty={items.length === 0 ? <div className="rt-empty">{empty}</div> : null} />
    </>
  );
}
