import { useEffect, useRef, useState } from "react";
import { shortClass } from "@lupa/core";
import { api } from "./lupa";
import { remember } from "./Home";
import type { Shared } from "./shared";

/** The search box in the top bar: opens a class or a method. Shown on every screen except Home and Settings. */
export function Finder(props: Shared) {
  const { app, go, setStatus, refresh } = props;
  const [value, setValue] = useState("");
  const [open, setOpen] = useState(false);
  const [say, setSay] = useState("");
  const [names, setNames] = useState<string[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const latest = useRef("");
  const timer = useRef<number | undefined>(undefined);
  latest.current = value;

  const typed = value.trim();
  const line = /:(\d+)(?:-(\d+))?$/.exec(typed);

  const search = async (text: string) => {
    setOpen(true);
    if (text.length < 2 || !app) {
      setNames([]);
      setSay(app ? "Type a few letters of a class name, for example Order. A line or a block also works: OrderService:42 or OrderService:40-58." : "No application is connected yet.");
      return;
    }
    const name = text.split(":")[0];
    try {
      const found = await api.get<string[]>("/classes?app=" + encodeURIComponent(app) + "&q=" + encodeURIComponent(name.split(".").pop() ?? ""));
      if (latest.current.trim() !== text) return;
      setNames(found.slice(0, 12));
      setSay(found.length === 0 ? "The application has not used a class with “" + name + "” in its name yet." : "");
    } catch (failure) { setNames([]); setSay("Could not search: " + (failure as Error).message); }
  };

  useEffect(() => {
    const on = (event: KeyboardEvent) => {
      const tag = document.activeElement ? document.activeElement.tagName : "";
      if (event.key === "/" && !/^(INPUT|SELECT|TEXTAREA)$/.test(tag)) { event.preventDefault(); input.current?.focus(); }
    };
    const click = (event: MouseEvent) => { if (box.current && !box.current.contains(event.target as Node)) setOpen(false); };
    document.addEventListener("keydown", on);
    document.addEventListener("click", click);
    return () => { document.removeEventListener("keydown", on); document.removeEventListener("click", click); clearTimeout(timer.current); };
  }, []);

  const choose = async (found: string) => {
    setOpen(false);
    setValue("");
    if (!line) { remember(app, found); go({ name: "class", className: found, watchId: null }); return; }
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

  return (
    <div className="finder" id="top-finder" ref={box}>
      <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="9" cy="9" r="5.5" /><path d="M13.2 13.2 17 17" /></svg>
      <input id="find" ref={input} type="text" autoComplete="off" spellCheck={false} placeholder="Open a class or a method…" aria-label="Open a class or a method"
        value={value}
        onFocus={() => search(typed)}
        onChange={(e) => { setValue(e.target.value); latest.current = e.target.value; clearTimeout(timer.current); const text = e.target.value.trim(); timer.current = window.setTimeout(() => search(text), 180); }}
        onKeyDown={(e) => {
          if (e.key === "Escape") { setOpen(false); input.current?.blur(); }
          if (e.key === "Enter" && open && names.length > 0) { e.preventDefault(); choose(names[0]); }
        }} />
      <kbd>/</kbd>
      {open && (
        <div id="palette" className="palette">
          {say && <div className="say">{say}</div>}
          {names.map((found) => (
            <button type="button" key={found} onClick={() => choose(found)}>
              <b>{shortClass(found)}</b><span>{found}</span>
              {line && <em>{"watch " + (line[2] ? "lines " + line[1] + "–" + line[2] : "line " + line[1])}</em>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
