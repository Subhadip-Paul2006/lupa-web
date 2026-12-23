import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { MidName, Wrapped } from "./names";

/** One line of a rail list: a class header, a watch, a package, a class. Its height is fixed, so the list can draw only what is on screen. */
export interface TreeItem {
  key: string;
  h: number;
  level: number;
  /** Group rows have aria-expanded and answer Right and Left. */
  group?: boolean;
  expanded?: boolean;
  selected?: boolean;
  /** The key of the group this row sits in (Left goes there). */
  parent?: string;
  /** What a screen reader says: the full name is in it. */
  label: string;
  className?: string;
  render(): ReactNode;
  /** Content of the header that stays at the top while its group scrolls (the class header of the Watches tab). */
  stuck?(): ReactNode;
  activate(): void;
  toggle?(): void;
  /** What the pop-up and the detail line say: the full name, the package, one muted line. */
  detail: { name: string; pkg: string; note: string; title?: string };
}

interface Props {
  items: TreeItem[];
  label: string;
  sticky?: boolean;
  /** Put the cursor in the filter field ("/"). */
  onSlash(): void;
  /** Rows that came on screen (the Watches tab asks for the methods of block watches from here). */
  onVisible?(items: TreeItem[]): void;
  empty?: ReactNode;
  /** A key to bring into view when the list is drawn the first time or when it changes by itself. */
  reveal?: string | null;
}

const OVERSCAN = 6;
const HOVER_MS = 400;

const upper = (offsets: number[], y: number): number => {
  let lo = 0, hi = offsets.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (offsets[mid] <= y) lo = mid; else hi = mid - 1; }
  return lo;
};

/** A virtual list with the keys of a tree: one tab stop, Up and Down, Right opens, Left closes or goes to the group, Home and End, Enter. */
export function RailTree({ items, label, sticky, onSlash, onVisible, empty, reveal }: Props) {
  const scroller = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(0);
  const [height, setHeight] = useState(480);
  const [active, setActive] = useState<string | null>(null);
  const [focused, setFocused] = useState<string | null>(null);
  const [pop, setPop] = useState<{ key: string; rect: DOMRect } | null>(null);
  const pending = useRef<string | null>(null);
  const hover = useRef<number | undefined>(undefined);

  const offsets = useMemo(() => {
    const out = new Array<number>(items.length + 1);
    let y = 0;
    for (let i = 0; i < items.length; i++) { out[i] = y; y += items[i].h; }
    out[items.length] = y;
    return out;
  }, [items]);
  const total = offsets[items.length];
  const index = useMemo(() => { const m = new Map<string, number>(); items.forEach((it, i) => m.set(it.key, i)); return m; }, [items]);

  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const measure = () => setHeight(el.clientHeight || 480);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const first = Math.max(0, upper(offsets, top) - OVERSCAN);
  let last = upper(offsets, top + height) + OVERSCAN;
  if (last > items.length - 1) last = items.length - 1;
  const shown = items.slice(first, last + 1);

  const selectedKey = items.find((it) => it.selected)?.key ?? null;
  const tabKey = active && index.has(active) ? active : selectedKey ?? items[0]?.key ?? null;
  const tabShown = tabKey !== null && index.has(tabKey) && index.get(tabKey)! >= first && index.get(tabKey)! <= last;

  // The group header that has scrolled out at the top stays there.
  let stuck: TreeItem | null = null;
  if (sticky) for (let i = Math.min(upper(offsets, top), items.length - 1); i >= 0; i--) { if (items[i].stuck) { if (offsets[i] < top) stuck = items[i]; break; } }
  const stuckH = stuck ? stuck.h : 0;

  const lastVisible = useRef("");
  useEffect(() => {
    if (!onVisible) return;
    const sig = shown.map((s) => s.key).join("|");
    if (sig !== lastVisible.current) { lastVisible.current = sig; onVisible(shown); }
  });

  const ensureVisible = useCallback((i: number) => {
    const el = scroller.current;
    if (!el) return;
    const item = items[i];
    const pad = sticky && !item.stuck ? 54 : 0;
    const t = offsets[i], b = t + item.h;
    if (t - pad < el.scrollTop) el.scrollTop = Math.max(0, t - pad);
    else if (b > el.scrollTop + el.clientHeight) el.scrollTop = b - el.clientHeight;
    setTop(el.scrollTop);
  }, [items, offsets, sticky]);

  const focusKey = useCallback((key: string) => {
    const i = index.get(key);
    if (i === undefined) return;
    pending.current = key;
    setActive(key);
    ensureVisible(i);
  }, [index, ensureVisible]);

  useEffect(() => {
    const key = pending.current;
    if (!key) return;
    const el = scroller.current?.querySelector<HTMLElement>('[data-key="' + key.replace(/(["\\])/g, "\\$1") + '"]');
    if (el) { pending.current = null; el.focus({ preventScroll: true }); }
  });

  // The selected row comes into view when the list is drawn or the selection moves by itself.
  const revealed = useRef<string | null>(null);
  useEffect(() => {
    const key = reveal ?? selectedKey;
    if (!key || revealed.current === key) return;
    const i = index.get(key);
    const el = scroller.current;
    if (i === undefined || !el) return;
    revealed.current = key;
    const t = offsets[i];
    if (t < el.scrollTop || t + items[i].h > el.scrollTop + el.clientHeight) { el.scrollTop = Math.max(0, t - Math.round(el.clientHeight / 3)); setTop(el.scrollTop); }
  }, [reveal, selectedKey, index, offsets, items]);

  const hidePop = () => { clearTimeout(hover.current); setPop(null); };
  const wide = () => window.innerWidth >= 700;
  const showPop = (key: string, el: HTMLElement) => { if (wide()) setPop({ key, rect: el.getBoundingClientRect() }); };
  useEffect(() => hidePop, []);
  useEffect(() => { if (pop && !index.has(pop.key)) hidePop(); }, [index, pop]);

  const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const cur = (event.target as HTMLElement).closest<HTMLElement>("[data-key]")?.dataset.key ?? tabKey;
    if (cur == null) return;
    const i = index.get(cur) ?? 0;
    const item = items[i];
    const go = (n: number) => { event.preventDefault(); const to = items[Math.max(0, Math.min(items.length - 1, n))]; if (to) focusKey(to.key); };
    switch (event.key) {
      case "ArrowDown": return go(i + 1);
      case "ArrowUp": return go(i - 1);
      case "Home": return go(0);
      case "End": return go(items.length - 1);
      case "PageDown": return go(i + Math.max(1, Math.floor(height / 52) - 1));
      case "PageUp": return go(i - Math.max(1, Math.floor(height / 52) - 1));
      case "ArrowRight":
        event.preventDefault();
        if (item.group && item.expanded === false) item.toggle?.();
        else if (item.group && items[i + 1]?.parent === item.key) focusKey(items[i + 1].key);
        return;
      case "ArrowLeft":
        event.preventDefault();
        if (item.group && item.expanded) item.toggle?.();
        else if (item.parent && index.has(item.parent)) focusKey(item.parent);
        return;
      case "Enter": case " ":
        event.preventDefault(); item.activate(); return;
      case "Escape": hidePop(); return;
      case "/": event.preventDefault(); event.stopPropagation(); onSlash(); return;
    }
  };

  const focusedItem = focused !== null ? items[index.get(focused) ?? -1] : undefined;
  const selectedItem = selectedKey !== null ? items[index.get(selectedKey) ?? -1] : undefined;
  const described = focusedItem ?? selectedItem;
  const popItem = pop ? items[index.get(pop.key) ?? -1] : undefined;

  return (
    <>
      <div className="rt-scroll" ref={scroller} onScroll={(e) => { setTop((e.target as HTMLElement).scrollTop); if (pop && focused === null) hidePop(); }}>
        {stuck && (
          <div className="rt-stuck" aria-hidden="true" style={{ height: stuckH, marginBottom: -stuckH }} onClick={() => stuck!.activate()}>{stuck.stuck!()}</div>
        )}
        <div className="rt-inner" role="tree" aria-label={label} tabIndex={tabShown || items.length === 0 ? -1 : 0} style={{ height: total }}
          onKeyDown={onKey}
          onFocus={(e) => { if (e.target === e.currentTarget && tabKey) focusKey(tabKey); }}
          onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) { setFocused(null); hidePop(); } }}>
          {shown.map((item, n) => {
            const i = first + n;
            return (
              <div key={item.key} data-key={item.key} role="treeitem" aria-level={item.level} aria-selected={item.selected ? true : false}
                aria-expanded={item.group ? !!item.expanded : undefined} aria-label={item.label} aria-describedby={pop?.key === item.key ? "rt-pop" : undefined}
                tabIndex={item.key === tabKey ? 0 : -1} className={"rt-item " + (item.className ?? "") + (item.selected ? " on" : "")}
                style={{ top: offsets[i], height: item.h }}
                onClick={(e) => { setActive(item.key); if ((e.target as HTMLElement).closest("[data-toggle]") && item.toggle) item.toggle(); else item.activate(); }}
                onFocus={(e) => { setActive(item.key); setFocused(item.key); showPop(item.key, e.currentTarget); }}
                onMouseEnter={(e) => { const el = e.currentTarget; clearTimeout(hover.current); hover.current = window.setTimeout(() => showPop(item.key, el), HOVER_MS); }}
                onMouseLeave={() => { clearTimeout(hover.current); setPop((p) => (p && focused !== p.key ? null : p)); }}>
                {item.render()}
              </div>
            );
          })}
        </div>
        {items.length === 0 && empty}
      </div>
      <div className="rt-detail" aria-live="off">
        {described ? (
          <>
            <div className="rt-dname mono">{described.detail.name}</div>
            <div className="rt-dnote">{described.detail.note}</div>
          </>
        ) : <div className="rt-dnote">Point at a row or move to it to read its full name here.</div>}
      </div>
      {pop && popItem && wide() && <Pop item={popItem} rect={pop.rect} />}
    </>
  );
}

function Pop({ item, rect }: { item: TreeItem; rect: DOMRect }) {
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: Math.round(rect.right + 8), top: Math.round(rect.top) });
  useLayoutEffect(() => {
    const rail = document.querySelector(".railx");
    const left = Math.round((rail ? rail.getBoundingClientRect().right : rect.right) + 8);
    const h = box.current?.offsetHeight ?? 100;
    const w = box.current?.offsetWidth ?? 430;
    setPos({ left: Math.max(8, Math.min(left, window.innerWidth - w - 8)), top: Math.max(8, Math.min(Math.round(rect.top - 4), window.innerHeight - h - 8)) });
  }, [rect, item.key]);
  const d = item.detail;
  return (
    <div className="rt-pop" id="rt-pop" role="tooltip" ref={box} style={{ left: pos.left, top: pos.top }}>
      <b className="rt-pname"><Wrapped name={d.title ?? d.name.slice(d.name.lastIndexOf(".") + 1)} /></b>
      {d.pkg && <div className="rt-ppkg mono">{d.pkg}</div>}
      <div className="rt-pnote">{d.note}</div>
    </div>
  );
}

export { MidName };
