import { useEffect, useRef, useState } from "react";
import { api, type Method } from "./lupa";
import { recentClasses, remember } from "./recent";
import { allKnownMethods, bare, describeClass, knownMethods, onDescribed } from "./describe";
import { classList, ensureClasses, isComplete } from "./classStore";
import { MidName, PkgName, packageOf, simpleName } from "./names";
import { askFocusNow } from "./focus";
import type { Shared } from "./shared";

type Row =
  | { kind: "class"; name: string; methods: number | null }
  | { kind: "method"; name: string; method: Method };

export interface FinderProps extends Shared {
  /** "top" is the box in the top bar, "big" the large one on Home. */
  variant?: "top" | "big";
  /** The / key puts the cursor in this box. Exactly one box on a screen should have it. */
  slash?: boolean;
  /** Narrow screens: the top box is a search button that opens the box. */
  compact?: boolean;
}

export const FIND_EVENT = "lupa:find";
/** Asks the search box to open with some text in it (the package name in the breadcrumb does this). */
export const askFind = (text: string): void => { window.dispatchEvent(new CustomEvent(FIND_EVENT, { detail: text })); };

const kindOf = (row: Row): string => {
  if (row.kind === "class") return row.methods === null ? "class" : "class, " + (row.methods === 1 ? "1 method" : row.methods + " methods");
  const m = row.method;
  return m.end > m.line ? "method, lines " + m.line + " to " + m.end : "method, line " + m.line;
};
const methodArgs = (m: Method): string => "(" + m.params.map((p) => p.trim().split(/\s+/)[0]).join(", ") + ")";
const methodLabel = (row: Extract<Row, { kind: "method" }>): string => bare(row.name) + "." + bare(row.method.name) + methodArgs(row.method);

/** How well a class name fits the text: the exact name first, then names that start with it, then names that contain it, then packages. */
function rank(full: string, q: string): number {
  const f = full.toLowerCase(), simple = f.slice(f.lastIndexOf(".") + 1);
  if (f === q || simple === q) return 0;
  if (simple.startsWith(q)) return 1;
  if (simple.includes(q)) return 2;
  return f.startsWith(q) ? 3 : 4;
}
const order = (q: string) => (a: string, b: string) => rank(a, q) - rank(b, q) || (rank(a, q) < 3 ? simpleName(a).length - simpleName(b).length : 0) || simpleName(a).localeCompare(simpleName(b)) || a.localeCompare(b);

const CLASS_ROWS = 12, METHOD_ROWS = 10, DESCRIBE_AT_MOST = 24;
/** "OrderService.process" asks for a method of a class; "com.booqi.salon.payment" asks for a package; "process" asks for classes and methods. */
const classDotMethod = /^(.*?[A-Z][\w$]*)\.([a-z_][\w$]*)$/;

function useNarrow(limit: number): boolean {
  const [narrow, setNarrow] = useState(() => window.innerWidth < limit);
  useEffect(() => {
    const on = () => setNarrow(window.innerWidth < limit);
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, [limit]);
  return narrow;
}

/** The search box: opens a class or a method. A line or a block also works: OrderService:42 or OrderService:40-58. */
export function Finder(props: FinderProps) {
  const { app, go, setStatus, refresh, variant = "top", slash = true, compact = false } = props;
  const big = variant === "big";
  const [value, setValue] = useState("");
  const [open, setOpen] = useState(false);
  const [say, setSay] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [active, setActive] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const latest = useRef("");
  const timer = useRef<number | undefined>(undefined);
  const veryNarrow = useNarrow(480);
  latest.current = value;

  const typed = value.trim();
  const line = /:(\d+)(?:-(\d+))?$/.exec(typed);

  const seq = useRef(0);
  const [more, setMore] = useState("");

  /** Class rows come at once (from what is known and from one answer of the server); method rows are added as the classes are described. */
  const search = async (text: string) => {
    const mine = ++seq.current;
    const alive = () => seq.current === mine && latest.current.trim() === text;
    setOpen(true);
    if (text.length < 2 || !app) {
      setRows([]); setMore("");
      setSay(app ? "Type a few letters of a class name, for example Order. A line or a block also works: OrderService:42 or OrderService:40-58." : "No application is connected yet.");
      return;
    }
    const name = text.split(":")[0];
    const asked = !line ? classDotMethod.exec(name) : null;
    const classPart = (asked ? asked[1] : name).toLowerCase();
    // A method name starts with a small letter: "process" looks for methods too, "Salon" only for classes.
    const methodPart = !line ? (asked ? asked[2] : !name.includes(".") && /^[a-z_]/.test(name) ? name : "").toLowerCase() : "";
    ensureClasses(app, []);
    const fromRecent = [...recentClasses(app, props.probes, props.me.name), ...props.probes.filter((p) => p.app === app).map((p) => p.class)];

    let fetched: string[] = [];
    let capped = false;
    const build = () => {
      const local = classList(app).filter((c) => c.toLowerCase().includes(classPart));
      const all = [...new Set([...fetched, ...local])].sort(order(classPart));
      const classRows: Row[] = all.slice(0, CLASS_ROWS).map((c) => { const list = knownMethods(app, c); return { kind: "class", name: c, methods: list ? list.length : null }; });
      const methodRows: Extract<Row, { kind: "method" }>[] = [];
      if (methodPart) {
        const sources = new Map<string, Method[]>(allKnownMethods(app));
        const scoped = asked ? all : [...sources.keys()];
        for (const c of scoped) {
          const list = sources.get(c);
          if (!list) continue;
          for (const m of list) if (!m.name.startsWith("new ") && bare(m.name).toLowerCase().includes(methodPart)) methodRows.push({ kind: "method", name: c, method: m });
        }
        methodRows.sort((x, y) => Number(bare(y.method.name).toLowerCase() === methodPart) - Number(bare(x.method.name).toLowerCase() === methodPart) || rank(x.name, classPart) - rank(y.name, classPart) || x.name.localeCompare(y.name));
      }
      const rowsNow = asked ? [...methodRows.slice(0, METHOD_ROWS + CLASS_ROWS)] : methodRows.length ? [...classRows.slice(0, 8), ...methodRows.slice(0, METHOD_ROWS)] : classRows;
      return { rows: rowsNow, classCount: all.length, methodCount: methodRows.length, shownClasses: asked ? 0 : methodRows.length ? Math.min(8, classRows.length) : classRows.length, shownMethods: asked ? Math.min(methodRows.length, METHOD_ROWS + CLASS_ROWS) : Math.min(methodRows.length, METHOD_ROWS), all };
    };
    let describing = 0, described = 0;
    const show = () => {
      if (!alive()) return;
      const r = build();
      setRows(r.rows);
      setActive((a) => Math.min(a, Math.max(0, r.rows.length - 1)));
      const parts: string[] = [];
      if (r.classCount > r.shownClasses && !asked) parts.push("Showing " + r.shownClasses + " of " + r.classCount + (!isComplete(app) && (capped || r.classCount >= 30) ? " or more" : "") + " classes.");
      if (methodPart && r.methodCount > r.shownMethods) parts.push("Showing " + r.shownMethods + " of " + r.methodCount + " methods found so far.");
      if (methodPart && describing > described) parts.push("Looking in " + (describing - described) + " more classes for methods…");
      else if (methodPart && !asked && r.methodCount > 0 && describing > 0) parts.push("Methods were looked up in " + describing + " classes. Type the class too, for example OrderService." + methodPart + ", to find the rest.");
      parts.push(r.rows.length > 0 ? "Keep typing to narrow the list." : "");
      setMore(parts.filter(Boolean).join(" "));
      setSay(r.rows.length === 0 && (fetchedDone || r.classCount === 0 && classList(app).length > 0) ? "The application has not used a class" + (methodPart && !line ? " or a method" : "") + " with “" + name + "” in its name yet." : "");
    };
    let fetchedDone = false;
    const stop = onDescribed(() => { if (alive()) requestAnimationFrame(show); });
    show();
    // One question to the server for the class names; the answer is only used for the names it holds.
    try {
      fetched = (await api.get<unknown[]>("/classes?app=" + encodeURIComponent(app) + "&q=" + encodeURIComponent(classPart))).map((i) => (typeof i === "string" ? i : String((i as { name?: string }).name ?? ""))).filter(Boolean);
      capped = fetched.length >= 30;
      fetchedDone = true;
      show();
    } catch (failure) {
      if (alive()) { fetchedDone = true; setRows([]); setSay("Could not search: " + (failure as Error).message); }
      stop();
      return;
    }
    // Methods: the classes that match come first, then the classes this person worked in, then the rest of the application.
    if (!line && methodPart && alive()) {
      const r = build();
      const next = [...new Set([...(asked ? r.all : r.all.slice(0, 6)), ...fromRecent, ...classList(app)])].filter((c) => knownMethods(app, c) === undefined).slice(0, DESCRIBE_AT_MOST);
      describing = next.length;
      show();
      await Promise.all(next.map((c) => describeClass(app, c, alive).then(() => { described++; })));
      if (alive()) show();
    }
    stop();
  };

  useEffect(() => {
    const on = (event: KeyboardEvent) => {
      const tag = document.activeElement ? document.activeElement.tagName : "";
      if (slash && event.key === "/" && !event.ctrlKey && !event.metaKey && !event.altKey && !/^(INPUT|SELECT|TEXTAREA)$/.test(tag) && !(document.activeElement as HTMLElement | null)?.isContentEditable) {
        event.preventDefault(); setExpanded(true); setTimeout(() => input.current?.focus(), 0);
      }
    };
    const click = (event: MouseEvent) => { if (box.current && !box.current.contains(event.target as Node)) setOpen(false); };
    const ask = (event: Event) => {
      if (big) return;
      const text = String((event as CustomEvent).detail ?? "");
      setExpanded(true); setValue(text); latest.current = text;
      setTimeout(() => { input.current?.focus(); search(text.trim()); }, 0);
    };
    document.addEventListener("keydown", on);
    document.addEventListener("click", click);
    window.addEventListener(FIND_EVENT, ask);
    return () => { document.removeEventListener("keydown", on); document.removeEventListener("click", click); window.removeEventListener(FIND_EVENT, ask); clearTimeout(timer.current); };
  }, [slash, big, app]);

  const choose = async (row: Row) => {
    setOpen(false);
    setValue("");
    setExpanded(false);
    const found = row.name;
    if (!line) {
      remember(app, found);
      if (row.kind === "method") askFocusNow(found, row.method.line);
      go({ name: "class", className: found, watchId: null });
      return;
    }
    const body: Record<string, unknown> = { kind: "line", line: parseInt(line[1], 10), expr: [], app, class: found };
    if (line[2] && parseInt(line[2], 10) > (body.line as number)) body.endLine = parseInt(line[2], 10);
    try {
      const created = await api.send<{ id: string }>("/probes", "POST", body);
      setStatus("");
      await refresh();
      remember(app, found);
      go({ name: "class", className: found, watchId: created.id });
    } catch (failure) { setStatus("Not started: " + (failure as Error).message); }
  };

  const hidden = !big && compact && !expanded;
  const placeholder = big ? (veryNarrow ? "Class or method" : "Type a class or a method, for example OrderService") : "Open a class or a method…";
  if (hidden) {
    return (
      <button type="button" className="iconbtn searchicon" aria-label="Search a class or a method" onClick={() => { setExpanded(true); setTimeout(() => input.current?.focus(), 0); }}>
        <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="9" cy="9" r="5.5" /><path d="M13.2 13.2 17 17" /></svg>
      </button>
    );
  }
  const first = rows.length > 0;
  return (
    <div className={"finder" + (big ? " big" : " topbox") + (compact && !big ? " compact" : "")} id={big ? undefined : "top-finder"} ref={box}>
      <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="9" cy="9" r="5.5" /><path d="M13.2 13.2 17 17" /></svg>
      <input id={big ? "home-find" : "find"} ref={input} type="text" autoComplete="off" spellCheck={false} placeholder={placeholder} aria-label={big ? "Search a class or a method" : "Open a class or a method"}
        aria-expanded={open} aria-controls={big ? "home-palette" : "palette"}
        value={value}
        onFocus={() => search(typed)}
        onBlur={() => { if (compact && !big && !latest.current) setTimeout(() => { if (document.activeElement !== input.current && !box.current?.contains(document.activeElement)) setExpanded(false); }, 150); }}
        onChange={(e) => { setValue(e.target.value); latest.current = e.target.value; clearTimeout(timer.current); const text = e.target.value.trim(); timer.current = window.setTimeout(() => search(text), 180); }}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            // The list closes first. Only when it is already closed does Esc leave the box.
            if (open) { e.stopPropagation(); setOpen(false); } else { input.current?.blur(); }
          }
          if (e.key === "ArrowDown" && open && first) { e.preventDefault(); setActive((a) => Math.min(rows.length - 1, a + 1)); }
          if (e.key === "ArrowUp" && open && first) { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
          if (e.key === "Enter" && open && first) { e.preventDefault(); choose(rows[Math.min(active, rows.length - 1)]); }
        }} />
      <kbd data-tiny>/</kbd>
      {open && (
        <div id={big ? "home-palette" : "palette"} className="palette" role="listbox">
          {first && <div className="say hintline">{"Matches for \"" + typed.split(":")[0] + "\". Enter opens the first. Esc closes this list first, before anything else."}</div>}
          {first && more && <div className="say more" role="status">{more}</div>}
          {!first && say && <div className="say">{say}</div>}
          {rows.map((row, i) => (
            <button type="button" role="option" aria-selected={i === active} className={i === active ? "on" : undefined} key={row.kind + row.name + (row.kind === "method" ? row.method.line : "")}
              aria-label={(row.kind === "class" ? row.name : row.name + "." + bare(row.method.name) + methodArgs(row.method)) + ", " + (line ? "watch " + (line[2] ? "lines " + line[1] + " to " + line[2] : "line " + line[1]) : kindOf(row))}
              onMouseEnter={() => setActive(i)} onClick={() => choose(row)}>
              <b className="mono">
                {row.kind === "class" ? <MidName name={simpleName(row.name)} /> : <><MidName name={simpleName(row.name)} /><span className="fm">{"." + bare(row.method.name) + methodArgs(row.method)}</span></>}
              </b>
              {packageOf(row.name) && <PkgName pkg={packageOf(row.name)} className="fpkg" />}
              <span className="fkind">{line ? "watch " + (line[2] ? "lines " + line[1] + " to " + line[2] : "line " + line[1]) : kindOf(row)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
