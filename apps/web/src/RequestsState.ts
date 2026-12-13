import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./lupa";
import type { Shared } from "./shared";

/* eslint-disable @typescript-eslint/no-explicit-any */
export type Req = any;

export interface Filters { status: string; method: string; q: string; within: string }
export interface TargetForm { name: string; url: string; token: string; allowChanges: boolean; testEnvironment: boolean }

const emptyForm = (): TargetForm => ({ name: "", url: "", token: "", allowChanges: false, testEnvironment: false });
const NONE: Filters = { status: "", method: "", q: "", within: "" };

/** Everything the Requests screen keeps: the list, the open request, the filters, the replay and check panels, the trace. */
export function useRequests(props: Shared) {
  const { app, me } = props;
  const write = me.write;
  const [filters, setFiltersState] = useState<Filters>(NONE);
  const fref = useRef<Filters>(NONE);
  const [list, setList] = useState<Req[]>([]);
  const [info, setInfo] = useState<Req>(null);
  const [open, setOpen] = useState<Req>(null);
  const [loaded, setLoaded] = useState(false);
  const [failure, setFailure] = useState("");
  const [page, setPage] = useState(0);
  const [tab, setTab] = useState("");
  const [frame, setFrame] = useState(0);
  const [level, setLevel] = useState("");
  const [logq, setLogq] = useState("");
  const [traceCmd, setTraceCmd] = useState<Req>(null);
  const [traceTick, setTraceTick] = useState(0);
  const [src, setSrc] = useState<Record<string, Req>>({});
  const seq = useRef(0);

  // sending requests again to a test environment
  const [targets, setTargets] = useState<Req[] | null>([]);
  const [targetId, setTargetId] = useState("");
  const [result, setResult] = useState<Req>(null);
  const [busy, setBusy] = useState(false);
  const [check, setCheck] = useState<Req>(null);
  const [days, setDays] = useState(5);
  const [form, setForm] = useState<TargetForm>(emptyForm());
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState("");

  // the database queries of the application, put together
  const [qsOpen, setQsOpen] = useState(false);
  const [qsList, setQsList] = useState<Req[] | null>(null);
  const [qsFor, setQsFor] = useState("");

  const setFilters = (next: Filters) => { fref.current = next; setFiltersState(next); };

  const load = useCallback(async (f: Filters = fref.current) => {
    if (!app) return;
    const mine = ++seq.current;
    const since = f.within ? "&since=" + encodeURIComponent(new Date(Date.now() - Number(f.within)).toISOString()) : "";
    const query = "app=" + encodeURIComponent(app) + "&limit=500" + (f.status ? "&status=" + f.status : "") + (f.method ? "&method=" + f.method : "") + (f.q ? "&q=" + encodeURIComponent(f.q) : "") + since;
    try {
      const settings = await api.get<Req>("/requests/settings?app=" + encodeURIComponent(app));
      const rows = await api.get<Req[]>("/requests?" + query);
      let found: Req[] | null;
      try { found = await api.get<Req[]>("/replay/targets?app=" + encodeURIComponent(app)); } catch { found = null; }
      if (mine !== seq.current) return;
      setInfo(settings); setList(rows); setTargets(found); setFailure("");
    } catch (problem) {
      if (mine !== seq.current) return;
      const status = (problem as { status?: number }).status;
      setFailure(status === 403 ? "You are not allowed to see this application's requests." : status === 404 ? "This server does not keep requests." : "Could not load the requests: " + (problem as Error).message);
    }
    setLoaded(true);
  }, [app]);

  // The application changed: start clean. Then read now and again every few seconds, like the rest of the app.
  useEffect(() => {
    if (!app) return;
    setFrame(0); setList([]); setInfo(null); setOpen(null); setLoaded(false); setFailure(""); setPage(0);
    setFilters({ ...fref.current, within: "" });
    load();
    const timer = setInterval(() => { load(); }, 4000);
    return () => { clearInterval(timer); seq.current++; };
  }, [app, load]);

  const changeFilters = (next: Filters) => { setFilters(next); setPage(0); return load(next); };
  const toggleFilter = (field: keyof Filters, value: string) => changeFilters({ ...fref.current, [field]: fref.current[field] === value ? "" : value });
  const clearFilters = () => changeFilters(NONE);
  const search = (q: string) => changeFilters({ ...fref.current, q });

  const openRequest = async (summary: { id: string }) => {
    try { setOpen(await api.get<Req>("/requests/" + encodeURIComponent(summary.id))); setTab(""); } catch (problem) { setOpen(null); setFailure("Could not open the request: " + (problem as Error).message); }
  };

  const target = targets && targets.some((t) => t.id === targetId) ? targetId : targets && targets[0] ? targets[0].id : "";

  const setCapture = async (capture: boolean) => {
    try { setInfo(await api.send<Req>("/requests/settings", "POST", { app, capture })); } catch (problem) { setFailure((problem as Error).message); }
  };

  const sendAgain = async (request: Req, confirmWrites: boolean) => {
    setBusy(true);
    if (!confirmWrites) { setResult(null); setError(""); }
    try { setResult(await api.send("/replay", "POST", { request: request.id, target, confirmWrites })); } catch (problem) { setError((problem as Error).message); }
    setBusy(false);
  };

  const removeTarget = async (id: string) => {
    try { await api.send("/replay/targets/remove", "POST", { app, id }); } catch (problem) { setError((problem as Error).message); }
    await load();
  };

  const addTarget = async () => {
    try {
      await api.send("/replay/targets", "POST", Object.assign({ app }, form));
      setShowForm(false); setForm(emptyForm()); setError("");
    } catch (problem) { setError((problem as Error).message); }
    await load();
  };

  const startCheck = async () => {
    setError("");
    try { setCheck(await api.send("/replay/check", "POST", { app, target, days })); } catch (problem) { setError((problem as Error).message); }
  };

  // The check is asked about once a second while it runs. The effect is cleaned up when the check or the screen goes away.
  const checkId = check && check.id, checkState = check && check.state, checkDone = check && check.done;
  useEffect(() => {
    if (!checkId || checkState !== "running") return;
    let live = true;
    const timer = setTimeout(async () => {
      try { const next = await api.get<Req>("/replay/check/" + checkId); if (live) setCheck(next); } catch { /* the check stops being asked about */ }
    }, checkDone === undefined || checkDone === 0 ? 800 : 1000);
    return () => { live = false; clearTimeout(timer); };
  }, [checkId, checkState, checkDone, check]);

  const armTrace = async (request: Req, mode: string, node: Req) => {
    const body: Req = { app, endpoint: request.trace ? request.trace.endpoint : endpointShape(request), mode };
    if (mode === "lines") { body.class = node[1]; body.method = node[2]; body.from = node[3]; body.to = node[4]; }
    try { setTraceCmd(await api.send("/requests/trace", "POST", body)); setFailure(""); } catch (problem) { setFailure((problem as Error).message); }
    setTraceTick((n) => n + 1);
  };

  // While the next request like this one is awaited, ask every two seconds. Cleaned up when it arrives, expires or the screen goes away.
  useEffect(() => {
    if (!app || !traceCmd || traceCmd.state !== "waiting") return;
    let live = true;
    const timer = setTimeout(async () => {
      try { const next = await api.get<Req>("/requests/trace?app=" + encodeURIComponent(app)); if (live) setTraceCmd(next); } catch { /* the next poll tries again */ }
      if (live) setTraceTick((n) => n + 1);
    }, 2000);
    return () => { live = false; clearTimeout(timer); };
  }, [app, traceCmd, traceTick]);

  const sourceOf = (className: string) => src[app + "|" + className];
  const wantSource = (className: string) => {
    const key = app + "|" + className;
    if (key in src) return;
    setSrc((now) => (key in now ? now : { ...now, [key]: null }));
    api.get<Req>("/source?app=" + encodeURIComponent(app) + "&class=" + encodeURIComponent(className))
      .then((found) => setSrc((now) => ({ ...now, [key]: found })))
      .catch(() => setSrc((now) => ({ ...now, [key]: { found: false } })));
  };

  const toggleQueries = async () => {
    const next = !qsOpen;
    setQsOpen(next);
    if (next && qsFor !== app) {
      try { setQsList(await api.get<Req[]>("/requests/queries?app=" + encodeURIComponent(app))); setQsFor(app); } catch (problem) { setQsList([]); setFailure((problem as Error).message); }
    }
  };

  return {
    app, me, write, filters, list, info, open, setOpen, loaded, failure, setFailure, page, setPage, tab, setTab, frame, setFrame, level, setLevel, logq, setLogq,
    traceCmd, load, toggleFilter, clearFilters, search, openRequest, armTrace, sourceOf, wantSource,
    targets, target, setTargetId, result, busy, check, days, setDays, form, setForm, showForm, setShowForm, error, setError,
    setCapture, sendAgain, removeTarget, addTarget, startCheck, qsOpen, qsList, toggleQueries
  };
}

export type C = ReturnType<typeof useRequests>;

export function endpointShape(request: Req): string {
  return request.method + " " + String(request.path).replace(/\/[0-9]+(?=\/|$)/g, "/{id}").replace(/\/[0-9a-fA-F]{8}-[0-9a-fA-F-]{27}(?=\/|$)/g, "/{id}");
}
