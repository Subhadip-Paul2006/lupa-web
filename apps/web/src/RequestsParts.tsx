import { useEffect, useState } from "react";
import { api } from "./lupa";
import type { C, Req } from "./RequestsState";

export const PAGE = 50;
export const DAY_MS = 86400000;

export const plural = (count: number, word: string): string => count.toLocaleString() + " " + word + (count === 1 ? "" : "s");
export const shortClass = (name: string): string => String(name).split(".").pop() ?? "";
export const clock = (iso: string): string => { const date = new Date(iso); return isNaN(date.getTime()) ? String(iso || "") : date.toLocaleTimeString([], { hour12: false }); };
export const dayLabel = (iso: string): string => new Date(iso).toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" });
export const dateTime = (date: Date): string => date.toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" }) + ", " + date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });

export function statusClass(request: Req): string { return request.error || request.status >= 500 ? "err" : request.status >= 400 ? "mth" : "off"; }

export function ago(iso: string): string {
  const seconds = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 60) return "just now";
  if (seconds < 3600) return Math.floor(seconds / 60) + " min ago";
  if (seconds < 86400) return Math.floor(seconds / 3600) + " h ago";
  return Math.floor(seconds / 86400) + " d ago";
}

export function inDays(iso: string, days: number): string {
  const left = new Date(iso).getTime() + days * DAY_MS - Date.now();
  if (left <= 0) return "expiring";
  if (left < 3600000) return "in " + Math.max(1, Math.round(left / 60000)) + " min";
  if (left < DAY_MS) return "in " + Math.round(left / 3600000) + " h";
  return "in " + Math.round(left / DAY_MS) + " days";
}

export const keptUntil = (request: Req, info: Req): Date => new Date(new Date(request.received || request.time).getTime() + (info ? info.days : 5) * DAY_MS);

export function prettyBody(text: string): string {
  try { return JSON.stringify(JSON.parse(text), null, 2); } catch { return text; }
}

/** Sending a stored request again is kept out of sight for now: open the page with ?advanced to see it. */
export function advanced(): boolean { return new URLSearchParams(location.search).has("advanced"); }

/** What the server says about the person; the shared type does not list every field. */
export const everywhere = (me: { write: boolean }): boolean => Boolean((me as { allApplications?: boolean }).allApplications) && me.write;

export function Badge({ text, tone }: { text: string; tone?: string }) {
  return <span className={"rbadge" + (tone ? " " + tone : "")}>{text}</span>;
}

export const OUTCOMES: Record<string, [string, string]> = {
  exact: ["Exact", "ok"], diverged: ["Diverged", "warn"], notReproduced: ["Could not reproduce", "ok"],
  unreachable: ["Target did not answer", "err"], blocked: ["Not sent", "warn"]
};
const outcome = (name: string): [string, string] => OUTCOMES[name] || [name, ""];

function TargetPicker({ c }: { c: C }) {
  return (
    <select aria-label="Test environment" value={c.target} onChange={(e) => c.setTargetId(e.target.value)}>
      {(c.targets || []).map((t) => <option key={t.id} value={t.id}>{t.name + "  " + t.url}</option>)}
    </select>
  );
}

function NoTargets({ c }: { c: C }) {
  return (
    <div className="note">
      {everywhere(c.me)
        ? "No test environment is listed for this application yet. Add one below; requests are only ever sent to places on this list."
        : "No test environment is listed for this application yet. An administrator adds one; requests are only ever sent to places on that list."}
    </div>
  );
}

export function ReplayPanel({ c, request }: { c: C; request: Req }) {
  const targets = c.targets;
  const head = (
    <div className="rreplayhead">
      <b>Send this request again</b><span className="muted">To a test environment from the list, never to production. Hidden values are sent as ***.</span>
    </div>
  );
  if (targets === null) return <section className="panel rreplay">{head}<div className="note">This server does not replay requests.</div></section>;
  if (targets.length === 0) return <section className="panel rreplay">{head}<NoTargets c={c} /><TargetsAdmin c={c} /></section>;
  const result = c.result;
  return (
    <section className="panel rreplay">
      {head}
      <div className="rreplayrow">
        <TargetPicker c={c} />
        <button type="button" className="primary small" disabled={c.busy || !c.me.write} onClick={() => c.sendAgain(request, false)}>{c.busy ? "Sending..." : "Send again"}</button>
      </div>
      {c.error && <div className="rerror">{c.error}</div>}
      {result && result.request === request.id && (
        <>
          <ReplayResult result={result} />
          {result.writes && <button type="button" className="small" disabled={!c.me.write} onClick={() => c.sendAgain(request, true)}>Send anyway, I know it changes data there</button>}
        </>
      )}
      <TargetsAdmin c={c} />
    </section>
  );
}

function ReplayResult({ result }: { result: Req }) {
  const [label, tone] = outcome(result.outcome);
  return (
    <div className="rresult">
      <div className="rresulttop"><Badge text={label} tone={tone} /><span>{result.note || ""}</span></div>
      {result.nowStatus !== undefined && (
        <>
          <div className="rstrip">
            {([["Status then", String(result.wasStatus)], ["Status now", String(result.nowStatus)], ["Took", result.ms + " ms"], ["Target", result.target]] as [string, string][]).map(([name, value]) => (
              <div key={name}><small className="muted">{name}</small><b className="mono">{value}</b></div>
            ))}
          </div>
          {result.caution && <div className="note">{result.caution}</div>}
          {result.nowBody && (
            <>
              <div className="rbodyhead">Answer now</div>
              <pre className="stackbox">{prettyBody(result.nowBody)}</pre>
            </>
          )}
        </>
      )}
    </div>
  );
}

export function TargetsAdmin({ c }: { c: C }) {
  if (!everywhere(c.me)) return <div className="rtargets" />;
  const { form, setForm } = c;
  const field = (label: string, key: "name" | "url" | "token", type: string, hint?: string) => (
    <label><span>{label}</span><input type={type} value={form[key]} placeholder={hint || ""} onChange={(e) => setForm({ ...form, [key]: e.target.value })} /></label>
  );
  const box = (label: string, key: "allowChanges" | "testEnvironment") => (
    <label className="rcheck"><input type="checkbox" checked={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.checked })} /><span>{label}</span></label>
  );
  return (
    <div className="rtargets">
      <div className="rreplayhead">
        <b>{"Test environments for " + c.app}</b>
        <button type="button" className="small" onClick={() => c.setShowForm(!c.showForm)}>{c.showForm ? "Close" : "Add one"}</button>
      </div>
      {(c.targets || []).map((t) => (
        <div className="rtarget" key={t.id}>
          <b>{t.name}</b>
          <span className="mono muted">{t.url + (t.allowChanges ? "  can receive changes" : "  reads only")}</span>
          <button type="button" className="small" onClick={() => c.removeTarget(t.id)}>Remove</button>
        </div>
      ))}
      {c.showForm && (
        <div className="rform">
          {field("Name", "name", "text", "staging")}
          {field("Address", "url", "text", "https://orders-test.internal:8080")}
          {field("Token the test environment expects (optional)", "token", "password")}
          {box("This is a test environment, not production", "testEnvironment")}
          {box("It has its own test data, so POST, PUT and DELETE may be sent to it", "allowChanges")}
          <button type="button" className="primary small" onClick={() => c.addTarget()}>Add test environment</button>
        </div>
      )}
    </div>
  );
}

export function QueriesPanel({ c }: { c: C }) {
  const list = c.qsList;
  return (
    <section className="panel rreplay">
      <div className="rreplayhead">
        <b>{"Database queries of " + c.app}</b>
        <span className="muted">Every query the stored requests ran, put together, worst first.</span>
        <button type="button" className="small" onClick={() => c.toggleQueries()}>{c.qsOpen ? "Hide" : "Show"}</button>
      </div>
      {c.qsOpen && (!list || list.length === 0
        ? <div className="note">No database calls were recorded yet. They appear for requests served after Lupa connected.</div>
        : list.slice(0, 15).map((query, index) => (
          <div className="rquery" key={index}>
            <div className="rresulttop">
              <b className="mono">{query.totalMs + " ms in " + plural(query.calls, "call")}</b>
              <span className="muted">{"slowest " + query.maxMs + " ms, in " + plural(query.requests, "request")}</span>
              {query.oneByOne && <Badge text={"One query per row, up to " + query.mostInOneRequest + " in one request"} tone="err" />}
            </div>
            <div className="mono">{query.sql}</div>
            <small className="muted mono">{(query.site ? query.site + "   " : "") + (query.endpoints || []).join(", ")}</small>
          </div>
        )))}
    </section>
  );
}

function Num({ value, label, min, max, onChange }: { value: string; label: string; min: number; max: number; onChange(v: string): void }) {
  return <input type="number" min={String(min)} max={String(max)} value={value} aria-label={label} onChange={(e) => onChange(e.target.value)} />;
}

/** Saves some settings of one application, then reads the list again. */
function useSave(c: C) {
  const [saving, setSaving] = useState(false);
  return [saving, async (body: Record<string, unknown>) => {
    setSaving(true);
    try { await sendSettings(body); c.setFailure(""); } catch (failure) { c.setFailure((failure as Error).message); }
    await c.load();
    setSaving(false);
  }] as const;
}
const sendSettings = (body: Record<string, unknown>) => api.send("/requests/settings", "POST", body);

export function LimitsPanel({ c, info }: { c: C; info: Req }) {
  const [slow, setSlow] = useState(String(info.slowMs || 800));
  const [space, setSpace] = useState(String(info.maxMb || 2048));
  const [limit, setLimit] = useState(String(info.perMinute || 60));
  useEffect(() => { setSlow(String(info.slowMs || 800)); }, [info.slowMs]);
  useEffect(() => { setSpace(String(info.maxMb || 2048)); }, [info.maxMb]);
  useEffect(() => { setLimit(String(info.perMinute || 60)); }, [info.perMinute]);
  const [savingMore, saveMore] = useSave(c);
  const [saving, save] = useSave(c);
  return (
    <div className="rfacts">
      <span className="keep">
        <label>Slow from</label>
        <Num value={slow} label="Slow from milliseconds" min={1} max={600000} onChange={setSlow} />
        <span>ms. Use at most</span>
        <Num value={space} label="Megabytes this application may use" min={1} max={102400} onChange={setSpace} />
        <span>{"MB (" + Math.round((info.usedKb || 0) / 1024 * 10) / 10 + " used). Picked requests stay."}</span>
        <button type="button" className="small" disabled={savingMore || !c.me.write} onClick={() => saveMore({ app: c.app, slowMs: Number(slow), maxMb: Number(space) })}>Save</button>
      </span>
      <span className="keep">
        <label>Store at most</label>
        <Num value={limit} label="Requests stored per minute" min={1} max={10000} onChange={setLimit} />
        <span>requests a minute from this application; the rest are counted and dropped</span>
        <button type="button" className="small" disabled={saving || !c.me.write} onClick={() => save({ app: c.app, perMinute: Number(limit) })}>Save</button>
      </span>
    </div>
  );
}

export function KeepDays({ c, info }: { c: C; info: Req }) {
  const [days, setDays] = useState(String(info.days));
  useEffect(() => { setDays(String(info.days)); }, [info.days]);
  const [saving, save] = useSave(c);
  return (
    <span className="keep">
      <label>Keep for</label>
      <Num value={days} label="Days to keep requests" min={1} max={14} onChange={setDays} />
      <span>days, all applications</span>
      <button type="button" className="small" disabled={saving} onClick={() => save({ days: Number(days) })}>Save</button>
    </span>
  );
}

export function CheckPanel({ c }: { c: C }) {
  const [days, setDays] = useState(String(c.days));
  const head = (
    <div className="rreplayhead">
      <b>Check a fix against real failures</b><span className="muted">Sends every request that ended in an exception again to a test environment and counts what is fixed.</span>
    </div>
  );
  if (c.targets === null) return <div />;
  if (c.targets.length === 0) return <section className="panel rreplay">{head}<NoTargets c={c} /><TargetsAdmin c={c} /></section>;
  const running = c.check && c.check.state === "running";
  return (
    <section className="panel rreplay">
      {head}
      <div className="rreplayrow">
        <TargetPicker c={c} />
        <span>failures of the last</span>
        <input type="number" min="1" max="14" value={days} aria-label="Days back" onChange={(e) => { setDays(e.target.value); c.setDays(Number(e.target.value) || 5); }} />
        <span>days</span>
        <button type="button" className="primary small" disabled={Boolean(running) || !c.me.write} onClick={() => c.startCheck()}>{running ? "Checking..." : "Check"}</button>
      </div>
      {c.error && <div className="rerror">{c.error}</div>}
      {c.check && c.check.app === c.app && <CheckResult check={c.check} />}
    </section>
  );
}

function CheckResult({ check }: { check: Req }) {
  const total = check.total || 0;
  const title = check.state === "running" ? "Checked " + check.done + " of " + total + "..." : check.state === "failed" ? "The check failed. " + (check.note || "") : total === 0 ? "No request ended in an exception in these days." : "Of " + total + " that threw an exception in the last " + check.days + " days:";
  const facts: [string, number, string][] = [["Fixed", check.fixed, "ok"], ["Still wrong", check.stillWrong, "err"], ["Diverged", check.diverged, "warn"], ["Could not check", check.couldNotCheck, ""]];
  return (
    <div className="rresult">
      <div className="rresulttop"><b>{title}</b></div>
      {total > 0 && (
        <>
          <div className="rstrip">{facts.map(([name, value]) => <div key={name}><small className="muted">{name}</small><b className="mono">{String(value)}</b></div>)}</div>
          {(check.results || []).map((result: Req, index: number) => {
            const [label, tone] = outcome(result.outcome);
            return <div className="rtarget" key={index}><Badge text={label} tone={tone} /><b className="mono">{result.method + " " + result.path}</b><span className="muted">{result.note || ""}</span></div>;
          })}
        </>
      )}
    </div>
  );
}
