import { useState } from "react";

/** The two side panels can be folded away so the code has the room. The choice is remembered in this browser. */
export function useFold(which: "rail" | "runs", fallback: boolean): [boolean, (value: boolean) => void] {
  const key = "lupa.fold." + which;
  const [value, setValue] = useState<boolean>(() => {
    try { const stored = localStorage.getItem(key); return stored === null ? fallback : stored === "1"; } catch { return fallback; }
  });
  return [value, (next) => { setValue(next); try { localStorage.setItem(key, next ? "1" : "0"); } catch { /* kept for this visit only */ } }];
}

export function FoldButton({ which, label, onFold }: { which: "rail" | "runs"; label: string; onFold(): void }) {
  return (
    <button type="button" className="small foldbtn" title={"Hide " + label.toLowerCase()} aria-label={"Hide " + label.toLowerCase()} onClick={onFold}>
      {which === "rail" ? "«" : "»"}
    </button>
  );
}

export function Slim({ which, label, count, onOpen }: { which: "rail" | "runs"; label: string; count?: string; onOpen(): void }) {
  return (
    <aside className={"panel slim " + which}>
      <button type="button" className="slimbtn" title={label} aria-label={"Show " + label.toLowerCase()} onClick={onOpen}>
        <span className="slimarrow">{which === "rail" ? "»" : "«"}</span>
        <span className="slimtext">{label}</span>
        {count && <b className="slimcount">{count}</b>}
      </button>
    </aside>
  );
}
