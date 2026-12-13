import { Guide, guideWanted } from "./Guide";
import { FoldButton, Slim, useFold } from "./Fold";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { RawEvent, Run, Selection } from "@lupa/core";
import { newestWatch, buildRuns, counted, drag, kind, navigate, plural, press, shortClass, state, timeLeft, title } from "@lupa/core";
import { api, type AppInfo, type Me, type Method, type Outline, type Probe, type Source } from "./lupa";
import { CodeBox, type CodeLine } from "./CodeBox";
import { LineControl } from "./LineControl";
import { RunsPanel } from "./RunsPanel";
import { Inspector } from "./Inspector";
import { recentClasses, remember } from "./Home";

interface Props {
  app: string;
  className: string;
  watchId: string | null;
  me: Me;
  probes: Probe[];
  apps: AppInfo[];
  onOpen(className: string, watchId: string | null): void;
  onChanged(): Promise<void>;
  onStatus(text: string): void;
  onAll(): void;
}

const stamp = (iso: string) => { const d = new Date(iso); return isNaN(d.getTime()) ? iso : d.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }); };

export function ClassView({ app, className, watchId, me, probes, onOpen, onChanged, onStatus, onAll }: Props) {
  const [source, setSource] = useState<Source | null>(null);
  const [outline, setOutline] = useState<Outline | null>(null);
  const [loaded, setLoaded] = useState<{ id: string; runs: Run[] }>({ id: "", runs: [] });
  const setRuns = (r: Run[]) => setLoaded({ id: openIdRef.current, runs: r });
  const openIdRef = useRef("");
  const [runId, setRunId] = useState<string | null>(null);
  const [sel, setSel] = useState<Selection | null>(null);
  const [kb, setKb] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [railFolded, setRailFolded] = useFold("rail", false);
  const [runsFolded, setRunsFolded] = useFold("runs", false);
  const [openChips, setOpenChips] = useState<Set<string>>(() => new Set());
  const [mode, setMode] = useState<"path" | "latest">("path");
  const inputRef = useRef<HTMLInputElement | null>(null);

  const mine = (p: Probe) => p.createdBy === me.name;
  const here = useMemo(() => probes.filter((p) => p.app === app && p.class === className), [probes, app, className]);
  const open = here.find((p) => p.id === watchId) ?? null;
  const active = here.filter((p) => p.kind !== "exception" && !state(p).done);
  const python = Boolean(source?.file?.endsWith(".py"));

  useEffect(() => {
    let live = true;
    setSource(null); setOutline(null); setSel(null); setKb(0);
    const query = "app=" + encodeURIComponent(app) + "&class=" + encodeURIComponent(className);
    api.get<Source>("/source?" + query).then((s) => live && setSource(s)).catch(() => live && setSource({ connected: false, lines: [] }));
    (async () => {
      for (let attempt = 0; attempt < 10 && live; attempt++) {
        try {
          const o = await api.get<Outline>("/describe?" + query);
          if (o && !o.pending) { if (live) setOutline(o); return; }
        } catch (failure) { if (live) setOutline({ error: (failure as Error).message }); return; }
        await new Promise((r) => setTimeout(r, 900));
      }
      if (live) setOutline((o) => o ?? { error: "The application did not answer. Is a copy of it running?" });
    })();
    return () => { live = false; };
  }, [app, className]);

  openIdRef.current = open?.id ?? "";
  const runs: Run[] = open && loaded.id === open.id ? loaded.runs : [];
  const hits = open?.hits ?? 0;
  useEffect(() => {
    let live = true;
    if (!open || hits === 0) { setLoaded({ id: open?.id ?? "", runs: [] }); setRunId(null); return; }
    api.get<RawEvent[]>("/events?limit=1000&app=" + encodeURIComponent(app) + "&probe=" + encodeURIComponent(open.id)).then((events) => {
      if (!live) return;
      const built = buildRuns(open, events);
      setLoaded({ id: open.id, runs: built });
      setRunId((current) => current && built.some((r) => r.id === current) ? current : ([...built].reverse().find((r) => r.focal) ?? built[built.length - 1])?.id ?? null);
    }).catch(() => { /* the next refresh tries again */ });
    return () => { live = false; };
  }, [app, open?.id, hits]);

  const run = runs.find((r) => r.id === runId) ?? null;
  const same = (() => {
    if (!source?.found || !outline?.methods) return null;
    let checked = 0, wrong = 0;
    for (const m of outline.methods) {
      if (m.name.startsWith("new ") || m.name.includes("$") || m.name.startsWith("<")) continue;
      const nm = m.name.split(".").pop() as string; checked++;
      let found = false;
      for (let l = m.line; l >= Math.max(1, m.line - 8) && !found; l--) found = (source.lines[l - 1] || "").includes(nm + "(");
      if (!found) wrong++;
    }
    return checked === 0 ? null : wrong === 0;
  })();
  const commitNote = (ok: boolean) => {
    const here0 = source?.commit || "", running = (source?.running || []).join(", ");
    if (ok) return running && here0 && !(source?.running || []).includes(here0) ? "this file matches what is running (source " + here0 + ", running " + running + ")" : (here0 ? "commit " + here0 + ", " : "") + "matches what is running";
    return running && here0 ? "this file differs from what is running: source is at " + here0 + ", running is " + running : "this file differs from what is running" + (here0 ? " (commit " + here0 + ")" : "");
  };
  const [whose, setWhose] = useState<"mine" | "everyone">("mine");

  const lines: CodeLine[] = useMemo(() => {
    if (source?.found) return source.lines.map((text, i) => ({ n: i + 1, text }));
    const methods = outline?.methods ?? [];
    if (methods.length === 0) return [];
    const wanted = new Map<number, CodeLine>();
    for (const m of methods) wanted.set(m.line, { n: m.line, text: (m.name.startsWith("new ") ? "" : "    ") + m.name + "(" + m.params.join(", ") + ")", skeleton: true, range: m.end > m.line ? "to line " + m.end : "" });
    const add = (n: number) => { if (n > 0 && !wanted.has(n)) wanted.set(n, { n, text: "", skeleton: true }); };
    for (const p of here.filter((c) => c.kind !== "exception")) { add(p.line); if (p.endLine > p.line) add(p.endLine); }
    if (sel) { add(sel.from); add(sel.to); }
    return [...wanted.values()].sort((a, b) => a.n - b.n);
  }, [source, outline, here, sel]);

  const numbers = useMemo(() => lines.map((l) => l.n), [lines]);

  const onKey = useCallback((event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp" || event.key === " ") {
      event.preventDefault();
      const next = navigate({ kb, sel }, event.key, event.shiftKey, numbers);
      setKb(next.kb); setSel(next.sel);
    } else if (event.key === "Enter" && sel) {
      event.preventDefault();
      requestAnimationFrame(() => inputRef.current?.focus());
    } else if (event.key === "Escape") {
      setSel(null);
    }
  }, [kb, sel, numbers]);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setSel(null); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, []);
  useEffect(() => { remember(app, className); }, [app, className]);

  useEffect(() => {
    const up = () => setDragging(false);
    window.addEventListener("mouseup", up);
    return () => window.removeEventListener("mouseup", up);
  }, []);

  async function start(body: Record<string, unknown>) {
    body.app = app; body.class = className;
    try {
      const created = await api.send<{ id?: string }>("/probes", "POST", body);
      setSel(null); onStatus("");
      await onChanged();
      if (created?.id) onOpen(className, created.id);
    } catch (failure) { onStatus("Not started: " + (failure as Error).message); }
  }

  async function stop(p: Probe) {
    try { await api.send("/probes/" + encodeURIComponent(p.id), "DELETE"); if (watchId === p.id) onOpen(className, null); }
    catch (failure) { onStatus("Could not stop it: " + (failure as Error).message); }
    await onChanged();
  }

  const method: Method | null = sel && sel.from === sel.to && outline?.methods
    ? outline.methods.find((m) => m.line === sel.from && m.end > m.line && m.end - m.line <= 60) ?? null : null;
  const index = run ? runs.indexOf(run) : -1;
  const move = (r: Run | undefined) => { if (r) setRunId(r.id); };
  const word = run?.kind === "blk" ? "Run " : run?.kind === "err" ? "Error " : "Capture ";
  const shown = whose === "mine" ? here.filter(mine) : here;
  const exceptionOn = here.some((p) => p.kind === "exception" && !state(p).done);

  return (
    <div className="cls">
      {railFolded ? <Slim which="rail" label="Classes and watches" onOpen={() => setRailFolded(false)} /> : <aside className="panel rail">
        <div className="ptitle"><span>Recent classes</span><FoldButton which="rail" label="Classes and watches" onFold={() => setRailFolded(true)} /></div>
        <div className="stack">
          {recentClasses(app, probes, me.name).map((name) => {
            const on = probes.filter((p) => p.app === app && p.class === name);
            return (
              <button type="button" key={name} className="cl" aria-current={name === className} onClick={() => onOpen(name, newestWatch(probes, app, name, me.name))}>
                <b>{shortClass(name)}</b><span className="mono">{name}</span>
                <small>{on.length + (on.length === 1 ? " watch" : " watches") + ", " + on.filter(mine).length + " yours"}</small>
              </button>
            );
          })}
        </div>
        <div className="ptitle"><span>Watches here</span><small>{here.length}</small></div>
        <div className="seg">
          <button type="button" aria-pressed={whose === "mine"} onClick={() => setWhose("mine")}>{"Mine " + here.filter(mine).length}</button>
          <button type="button" aria-pressed={whose === "everyone"} onClick={() => setWhose("everyone")}>{"Everyone " + here.length}</button>
        </div>
        <div className="stack">
          {!me.write && <p className="hint">You can only look, so Stop is off.</p>}
          {shown.length === 0 && <div className="empty">{"No watches on this class" + (whose === "mine" ? " of yours" : "") + ". Select lines in the code to start one."}</div>}
          {[...shown].reverse().slice(0, 12).map((p) => {
            const s = state(p);
            return (
              <div key={p.id} className="wrow" tabIndex={0} aria-current={watchId === p.id}
                onClick={() => onOpen(className, watchId === p.id ? null : p.id)}
                onKeyDown={(e) => { if (e.key === "Enter") onOpen(className, watchId === p.id ? null : p.id); }}>
                <span className={"dot " + (s.done ? "off" : kind(p))} />
                <span className="grow">
                  <b>{title(p, true)}</b>
                  <small>{counted(p) + (mine(p) ? "" : ", by " + p.createdBy)}</small>
                  {(s.say || s.done) && <span className={s.key === "problem" || s.key === "waiting" ? "said" : "muted"}>{s.text}</span>}
                  <span className="foot"><span>{s.done ? s.word : timeLeft(p)}</span>
                    <button type="button" className="small" disabled={!me.write} onClick={(e) => { e.stopPropagation(); stop(p); }}>{s.done ? "Remove" : "Stop"}</button></span>
                </span>
              </div>
            );
          })}
          {(shown.length > 12 || (whose === "mine" && here.length > here.filter(mine).length)) && (
            <button type="button" className="more" onClick={onAll}>{(whose === "mine" ? here.length - here.filter(mine).length : shown.length - 12) + " more" + (whose === "mine" ? " from other people" : "")}</button>
          )}
        </div>
      </aside>}

      <section className="panel mid">
        {!open && guideWanted(probes, app, me.name) && <Guide at={2} />}
        <div className="filehead">
          <span className="fname">{source?.found && source.file ? source.file.split("/").pop() : shortClass(className)}</span>
          {source?.found && same === true && <span className="badge"><svg viewBox="0 0 14 14" fill="none" aria-hidden="true"><path d="M2.5 7.5 5.5 10.5 11.5 3.5" /></svg><span>{commitNote(true)}</span></span>}
          {source?.found && same === false && <span className="badge warn"><svg viewBox="0 0 14 14" fill="none" aria-hidden="true"><path d="M7 3.500v4.500M7 10.500v.010" /></svg><span>{commitNote(false)}</span></span>}
          {source && !source.found && <span className="badge plain">{source.connected ? "this class's source file was not found" : "source is not connected"}</span>}
          <span className="spacer" />
          <button type="button" disabled={exceptionOn || !me.write} onClick={() => start({ kind: "exception" })}>{exceptionOn ? "Errors are being caught" : "Catch errors in this class"}</button>
        </div>
        {open && run && (
          <div className="stepper">
            <button type="button" className="small" disabled={index <= 0} onClick={() => move(runs[index - 1])}>Earlier</button>
            <b>{word + (index + 1).toLocaleString() + " of " + runs.length.toLocaleString()}</b>
            <button type="button" className="small" disabled={index >= runs.length - 1} onClick={() => move(runs[index + 1])}>Later</button>
            <button type="button" className="small" disabled={index >= runs.length - 1} onClick={() => move(runs[runs.length - 1])}>Newest</button>
            {run.kind === "blk" && (() => {
              const same = runs.slice(index + 1).find((o) => o.key === run.key) ?? runs.find((o) => o.key === run.key && o !== run);
              return <button type="button" className="small" disabled={!same} onClick={() => move(same)}>Next on this path</button>;
            })()}
            <span className="meta">{stamp(run.time) + (run.host ? " on host " + run.host : "") + (run.kind === "err" ? "  " + run.what : "")}</span>
          </div>
        )}
        {open && run && run.kind === "mth" && (
          <div className="stepper">
            {runs.length === 1 && <span className="meta">There is only one capture so far, so Earlier and Later are off.</span>}
            {runs.length > 1 && index === 0 && <span className="meta">This is capture 1, the oldest. There is nothing earlier.</span>}
            {runs.length > 1 && index === runs.length - 1 && <span className="meta">This is the newest capture, so there is no later one. New captures show up here by themselves.</span>}
            {index >= 0 && index < runs.length - 1 && (
              <span className="meta">Not following the newest capture. <button type="button" className="small" onClick={() => move(runs[runs.length - 1])}>Follow newest</button></span>
            )}
            <span className="meta">A capture is one time your code went through this line. Capture 1 is the oldest{runs.length > 1 ? ", capture " + runs.length.toLocaleString() + " is the newest." : "."}</span>
          </div>
        )}
        {open && !run && state(open).done && state(open).key === "finished" && open.hits === 0 && (
          <div className="waiting"><b>{"Done. Line " + open.line + " never ran" + "."}</b>
            <span>Nothing called this code while the watch was on, so there is nothing to show.</span>
            <button type="button" className="small" disabled={!me.write} onClick={() => start({ kind: "line", line: open.line, ...(open.endLine > open.line ? { endLine: open.endLine } : {}), expr: [] })}>{"Watch again"}</button></div>
        )}
        {open && !run && !(state(open).done && state(open).key === "finished" && open.hits === 0) && (
          <div className="waiting"><b>{state(open).key === "ready" ? "Watching. Now make this code run." : state(open).word + "."}</b><span>{state(open).key === "ready" ? "Use your application the way that reaches " + title(open, true).toLowerCase() + ": call the endpoint, press the button, run the job. The values appear here by themselves, usually within a few seconds. It stops watching by itself in " + (timeLeft(open).replace(" left", "") || "a moment") + "." : state(open).text}</span>
            {open.kind !== "exception" && state(open).key !== "problem" && !state(open).done && (
              <details className="why"><summary>Why it can take a while</summary>
                <p>Code that has not been called cannot be captured. Line {open.line} only runs when something calls this code, and a condition on the line can keep it from running.</p>
                <p>If you set a condition and it has not been true: press Stop, then watch again without the condition.</p>
                <p>If nothing runs it for {Math.max(1, Math.round((new Date(open.expiresAt).getTime() - Date.now()) / 60000))} more minutes, the watch ends by itself. Your app keeps running.</p>
              </details>
            )}
          </div>
        )}
        <CodeBox lines={lines} className={className} python={python} watches={active} run={open ? run : null} sel={sel} kb={kb} dragging={dragging}
          empty={outline?.error ? outline.error : "Asking the application for this class…"}
          onPress={(n, shift) => { const r = press(sel, n, shift); setSel(r.sel); setDragging(r.dragging); }}
          onEnter={(n) => { if (dragging && sel) setSel(drag(sel, n)); }}
          openChips={openChips}
          onToggleChip={(key) => setOpenChips((cur) => { const next = new Set(cur); if (next.has(key)) next.delete(key); else next.add(key); return next; })}
          onKey={onKey}
          onOpenWatch={(p) => onOpen(className, p.id)}
          control={sel && (
            <LineControl sel={sel} python={python} write={me.write} method={method} inputRef={inputRef}
              onWhen={(value) => setSel((s) => (s ? { ...s, when: value } : s))} onStart={start} onCancel={() => setSel(null)}
              existing={here.find((p) => p.kind !== "exception" && !state(p).done && mine(p) && p.line === sel.from && (p.endLine || p.line) === (sel.to > sel.from ? sel.to : p.line)) ?? null}
              onOpenExisting={(p) => { setSel(null); onOpen(className, p.id); }} />
          )} />
        <div className="legend">
          {run && run.kind === "blk"
            ? <span>{plural(run.path!.length, "line")} ran in this run.</span>
            : <span>Click a line to watch it, or drag over several lines for a block.</span>}
        </div>
      </section>

      {open && runsFolded && <Slim which="runs" label={kind(open) === "mth" ? "Variables" : run?.kind === "err" ? "Errors caught" : "Runs"} count={runs.length.toLocaleString()} onOpen={() => setRunsFolded(false)} />}
      {open && !runsFolded && (kind(open) === "mth"
        ? <Inspector probe={open} runs={runs} current={run} me={me} setStatus={onStatus} fold={<FoldButton which="runs" label="Variables" onFold={() => setRunsFolded(true)} />} />
        : <RunsPanel probe={open} runs={runs} current={run} mode={mode} className={className} onMode={setMode} onPick={(r) => setRunId(r.id)} fold={<FoldButton which="runs" label={run?.kind === "err" ? "Errors caught" : "Runs"} onFold={() => setRunsFolded(true)} />} />)}
    </div>
  );
}
