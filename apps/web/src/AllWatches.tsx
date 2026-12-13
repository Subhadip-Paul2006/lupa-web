import { Fragment, useEffect, useMemo, useState } from "react";
import type { Probe } from "@lupa/core";
import { kind, plural, state, timeLeft, title } from "@lupa/core";
import { api } from "./lupa";
import type { Shared } from "./shared";

interface Filters { whose: "mine" | "everyone"; state: string; cls: string; by: string; search: string; shown: number }
type Field = "whose" | "state" | "cls" | "by";

// Kept while the page is open, so coming back to this screen shows the same filters.
let kept: Filters = { whose: "everyone", state: "", cls: "", by: "", search: "", shown: 40 };

const STATES: [string, string][] = [["capturing", "Capturing"], ["ready", "Ready"], ["waiting", "Waiting"], ["problem", "Problem"], ["finished", "Finished"]];
const watches = (n: number) => plural(n, "watch").replace("watchs", "watches");
const people = (n: number) => plural(n, "person").replace("persons", "people");

export function AllWatches({ app, me, probes, go, setStatus, refresh }: Shared) {
  const [f, setF] = useState<Filters>(kept);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [stopping, setStopping] = useState(false);
  const change = (patch: Partial<Filters>) => setF((old) => { kept = { ...old, ...patch }; return kept; });
  const mine = (p: Probe) => p.createdBy === me.name;

  const total = useMemo(() => probes.filter((p) => p.app === app), [probes, app]);
  const matching = useMemo(() => {
    const wanted = f.search.trim().toLowerCase();
    return total
      .filter((p) => (f.whose === "everyone" || mine(p)) && (!f.state || state(p).key === f.state)
        && (!f.cls || p.class === f.cls) && (!f.by || p.createdBy === f.by)
        && (!wanted || (title(p) + " " + p.class + " " + p.createdBy + " " + p.line).toLowerCase().includes(wanted)))
      .sort((a, b) => (state(a).done ? 1 : 0) - (state(b).done ? 1 : 0) || b.hits - a.hits || parseInt(b.id.slice(1), 10) - parseInt(a.id.slice(1), 10));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [total, f.whose, f.state, f.cls, f.by, f.search, me.name]);

  // A watch that no longer matches (or is gone) is no longer picked.
  useEffect(() => {
    setPicked((old) => {
      const ids = new Set(matching.map((p) => p.id));
      const next = new Set([...old].filter((id) => ids.has(id)));
      return next.size === old.size ? old : next;
    });
  }, [matching]);

  const option = (field: Field, value: string, label: string, count: number) => (
    <button type="button" className="frow" key={field + "|" + value} aria-pressed={f[field] === value}
      onClick={() => change({ [field]: f[field] === value && field !== "whose" ? "" : value, shown: 40 } as Partial<Filters>)}>
      <span className="grow">{label}</span><em>{count.toLocaleString()}</em>
    </button>
  );
  const top = (pick: (p: Probe) => string) => {
    const counts = new Map<string, number>();
    for (const p of total) counts.set(pick(p), (counts.get(pick(p)) || 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1]);
  };
  const classes = top((p) => p.class), names = top((p) => p.createdBy ?? "");
  const capturing = (list: Probe[]) => list.filter((p) => state(p).key === "capturing").length;

  async function stop(p: Probe) {
    try { await api.send("/probes/" + encodeURIComponent(p.id), "DELETE"); setPicked((old) => { const n = new Set(old); n.delete(p.id); return n; }); }
    catch (failure) { setStatus("Could not stop it: " + (failure as Error).message); }
    await refresh();
  }

  const shown = matching.slice(0, f.shown);
  const chosen = matching.filter((p) => picked.has(p.id));
  const groups = new Map<string, Probe[]>();
  for (const p of shown) { if (!groups.has(p.class)) groups.set(p.class, []); groups.get(p.class)!.push(p); }

  async function stopChosen() {
    setStopping(true);
    for (const p of chosen) { try { await api.send("/probes/" + encodeURIComponent(p.id), "DELETE"); } catch { /* the list shows what is left */ } }
    setPicked(new Set());
    setStopping(false);
    refresh();
  }

  const header = (
    <div className="arow head">
      <span /><span>Watch</span><span>State</span><span>Started by</span><span>Captured</span><span>Stops in</span><span />
    </div>
  );

  return (
    <div className="all">
      <aside className="panel filters">
        <h4>Whose</h4>
        {option("whose", "mine", "Mine", total.filter(mine).length)}
        {option("whose", "everyone", "Everyone", total.length)}
        <h4>State</h4>
        {STATES.map(([key, label]) => option("state", key, label, total.filter((p) => state(p).key === key).length))}
        <h4>Class</h4>
        {classes.slice(0, 6).map(([name, count]) => option("cls", name, name, count))}
        {classes.length > 6 && <h4>{plural(classes.length, "class").replace("classs", "classes") + ": use the search"}</h4>}
        <h4>Started by</h4>
        {names.slice(0, 6).map(([name, count]) => option("by", name, name, count))}
        {names.length > 6 && <h4>{names.length + " people: use the search"}</h4>}
      </aside>

      <section className="panel list">
        <div className="head">
          <h1>{"All watches in " + app}</h1>
          <span>{watches(total.length) + ", " + capturing(total) + " capturing now"}</span>
        </div>
        <div className="tools">
          <input type="search" placeholder="Search by class, method, line or person" aria-label="Search watches" value={f.search}
            onChange={(e) => change({ search: e.target.value, shown: 40 })} />
        </div>
        <div className="stack" id="all-list">
          {picked.size > 0 && (
            <div className="selbar">
              <b>{chosen.length + " selected"}</b>
              <span>{chosen.filter(mine).length + " are yours"}</span>
              <button type="button" className="small" onClick={() => setPicked(new Set())}>Clear</button>
              <button type="button" className="primary small" disabled={!me.write || stopping} onClick={stopChosen}>{"Stop " + chosen.length}</button>
            </div>
          )}
          {matching.length === 0 ? <div className="empty">No watch matches. Clear a filter on the left, or search for something else.</div> : (
            <>
              {[...groups].map(([name, members]) => {
                const allOf = matching.filter((p) => p.class === name);
                return (
                  <Fragment key={name}>
                    <div className="grp">
                      <b>{name}</b>
                      <span>{watches(allOf.length) + ", " + capturing(allOf) + " capturing, " + people(new Set(allOf.map((p) => p.createdBy)).size)}</span>
                      <button type="button" onClick={() => go({ name: "class", className: name, watchId: null })}>Open the class</button>
                    </div>
                    {header}
                    {members.map((p) => {
                      const where = state(p);
                      return (
                        <div className="arow" key={p.id}>
                          <input type="checkbox" checked={picked.has(p.id)} aria-label={"Select " + title(p)}
                            onChange={(e) => setPicked((old) => { const n = new Set(old); if (e.target.checked) n.add(p.id); else n.delete(p.id); return n; })} />
                          <span className="t" onClick={() => go({ name: "class", className: p.class, watchId: p.id })}>
                            {title(p)}
                            {(where.say || where.done) && <small className={where.key === "problem" ? "bad" : undefined}>{where.text}</small>}
                          </span>
                          <span className="st"><i className={"dot " + (where.done ? "off" : where.key === "problem" ? "err" : where.key === "waiting" ? "mth" : kind(p))} />{where.word}</span>
                          <span className={mine(p) ? "mine" : undefined}>{p.createdBy}</span>
                          <span className="mono">{p.hits.toLocaleString()}</span>
                          <span className="muted">{where.done ? "stopped" : timeLeft(p)}</span>
                          <button type="button" className="small" disabled={!me.write} onClick={() => stop(p)}>{where.done ? "Remove" : "Stop"}</button>
                        </div>
                      );
                    })}
                  </Fragment>
                );
              })}
              <div className="foot">
                <span>{"Showing " + shown.length + " of " + matching.length.toLocaleString()}</span>
                {matching.length > shown.length && <button type="button" onClick={() => change({ shown: f.shown + 40 })}>Show the next 40</button>}
              </div>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
