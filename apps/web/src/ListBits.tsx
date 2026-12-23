import { useEffect, useRef, type ReactNode } from "react";

/** The lock drawn at 14 px on every control that is off for a person who can only look. */
export const LOCK14 = <svg className="lock14" viewBox="0 0 20 20" width="14" height="14" aria-hidden="true"><rect x="4" y="9" width="12" height="8" rx="2" /><path d="M7 9V6a3 3 0 0 1 6 0v3" /></svg>;

/**
 * A control that is off: dashed edge, a lock, aria-disabled, still reachable with the keyboard.
 * It points to the words that say why (describedBy), and pressing it shows them (onPress).
 */
export function OffControl({ label, describedBy, onPress, className = "", children }: { label: string; describedBy: string; onPress(): void; className?: string; children?: ReactNode }) {
  return (
    <button type="button" className={"off " + className} aria-disabled="true" aria-describedby={describedBy} aria-label={label} onClick={(e) => { e.preventDefault(); onPress(); }}>
      {LOCK14}{children}
    </button>
  );
}

/** Calls `more` when the marker comes near the bottom of the screen: rows load as you scroll. */
export function useNearEnd(more: () => void, active: boolean, key: unknown): React.RefObject<HTMLDivElement | null> {
  const mark = useRef<HTMLDivElement>(null);
  const latest = useRef(more);
  latest.current = more;
  useEffect(() => {
    const el = mark.current;
    if (!el || !active) return;
    if (typeof IntersectionObserver === "undefined") { latest.current(); return; }
    const watcher = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) latest.current(); }, { rootMargin: "600px 0px" });
    watcher.observe(el);
    return () => watcher.disconnect();
  }, [active, key]);
  return mark;
}

/** An address cut in the middle: the last 20 characters always show. */
export function PathName({ path }: { path: string }) {
  const TAIL = 20;
  const cut = path.length > TAIL + 8;
  return (
    <span className="midname mono" data-full={path}>
      {cut && <span className="midfront">{path.slice(0, path.length - TAIL)}</span>}
      <span className="midtail">{cut ? path.slice(path.length - TAIL) : path}</span>
    </span>
  );
}
