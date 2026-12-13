import { useEffect, useState } from "react";
import type { Shared } from "./shared";
import { useRequests, type C, type Req } from "./RequestsState";
import { RequestDetail } from "./RequestDetail";
import { Badge, CheckPanel, DAY_MS, KeepDays, LimitsPanel, PAGE, QueriesPanel, advanced, ago, clock, dateTime, dayLabel, everywhere, inDays, keptUntil, plural, shortClass } from "./RequestsParts";

function Banner({ c, info }: { c: C; info: Req }) {
  const [busy, setBusy] = useState(false);
  return (
    <div className={"rbanner" + (info.capturing ? "" : " off")}>
      <b>{info.capturing ? "Requests are stored for this app" : "Requests are not stored right now"}</b>
      <span className="muted">{info.capturing ? "Passwords, tokens, cookies and keys are never kept. Bodies are kept only when the application turns that on (lupa.capture.bodies), and then with sensitive values hidden." : "Older requests stay until their date. Start storing and new requests show up here."}</span>
      <button type="button" className={info.capturing ? "small" : "primary small"} disabled={busy || !c.me.write} onClick={async () => {
        setBusy(true);
        await c.setCapture(!info.capturing);
        setBusy(false);
      }}>{info.capturing ? "Stop storing" : "Start storing requests"}</button>
    </div>
  );
}

function FilterRow({ c, field, value, label, count }: { c: C; field: "status" | "method" | "within"; value: string; label: string; count?: number | null }) {
  return (
    <button type="button" className="frow" aria-pressed={c.filters[field] === value} onClick={() => c.toggleFilter(field, value)}>
      <span className="grow">{label}</span>
      {count === undefined ? <span /> : <em>{Number(count).toLocaleString()}</em>}
    </button>
  );
}

function RequestList({ c }: { c: C }) {
  const { list, info, filters } = c;
  if (c.failure) return <div className="stack" id="req-list"><div className="empty bad">{c.failure}</div></div>;
  if (list.length === 0) {
    const filtered = filters.status || filters.method || filters.q || filters.within;
    return (
      <div className="stack" id="req-list">
        {filtered ? (
          <>
            <div className="empty">{"No request matches these filters. " + (info ? plural(info.count, "stored request") + " are hidden by them." : "")}</div>
            <button type="button" className="primary small" onClick={() => c.clearFilters()}>Clear filters</button>
          </>
        ) : !c.loaded ? <div className="empty">Loading…</div>
          : info && !info.capturing ? <div className="empty">Requests are not stored right now, and nothing was stored before.</div>
          : (
            <>
              <div className="empty">{"Waiting for the first request. " + c.app + " is connected and Lupa is ready. As soon as a client calls it, the request is stored and shows up here within a few seconds."}</div>
              <pre className="stackbox">{"curl http://<address of " + c.app + ">/<any endpoint>"}</pre>
            </>
          )}
      </div>
    );
  }
  const pages = Math.ceil(list.length / PAGE);
  const page = Math.min(c.page || 0, pages - 1);
  const shown = list.slice(page * PAGE, page * PAGE + PAGE);
  const rows = [];
  let day = "";
  for (const request of shown) {
    const label = dayLabel(request.time);
    if (label !== day) {
      day = label;
      const same = list.filter((other) => dayLabel(other.time) === label).length;
      const today = label === dayLabel(new Date().toISOString());
      rows.push(
        <div className="rday" key={"day" + label + request.id}>
          <b>{today ? "Today" : label}</b><span className="muted">{today ? label + ", " + plural(same, "request") : plural(same, "request")}</span>
        </div>
      );
    }
    const until = keptUntil(request, info);
    const bad = request.error || request.status >= 500;
    rows.push(
      <div className="arow rrow" key={request.id} tabIndex={0} onClick={() => c.openRequest(request)} onKeyDown={(e) => { if (e.key === "Enter") c.openRequest(request); }}>
        <span><b className="mono">{clock(request.time)}</b><small className="muted">{ago(request.time)}</small></span>
        <span className="t">
          <span className="mono">{request.method + " " + request.path + (request.query ? "?" + request.query : "")}</span>
          {(request.error || request.status >= 500 || request.slow || request.picked) && (
            <span className="tags">
              {request.error && <Badge text={shortClass(request.error)} tone="err" />}
              {request.status >= 500 && <Badge text="Status 5xx" tone="err" />}
              {request.slow && <Badge text="Slow" tone="warn" />}
              {request.picked && <Badge text="Picked" tone="ok" />}
            </span>
          )}
          {request.errorMessage && <small className="bad">{request.errorMessage}</small>}
        </span>
        <span className="st"><b className="mono">{String(request.status || "-")}</b><Badge text={bad ? "ERR" : request.status >= 400 ? "WARN" : "OK"} tone={bad ? "err" : request.status >= 400 ? "warn" : "ok"} /></span>
        <span className="mono muted">{request.ms.toLocaleString() + " ms"}</span>
        <span className="mono muted">{request.id.split(".").pop()}</span>
        <span><span>{dateTime(until)}</span><small className="muted">{inDays(until.toISOString(), 0)}</small></span>
      </div>
    );
  }
  return (
    <div className="stack" id="req-list">
      <div className="arow head rrow">
        <span>Time</span><span>Request</span><span>Status</span><span>Duration</span><span>Request id</span><span>Kept until</span>
      </div>
      {rows}
      <div className="foot">
        <span>{(page * PAGE + 1) + " to " + (page * PAGE + shown.length) + " of " + list.length.toLocaleString() + (list.length >= 500 ? " newest. Filter to narrow it down." : "")}</span>
        {pages > 1 && (
          <>
            <button type="button" className="small" disabled={page === 0} onClick={() => c.setPage(page - 1)}>Previous</button>
            <span className="muted">{"Page " + (page + 1) + " of " + pages}</span>
            <button type="button" className="small" disabled={page >= pages - 1} onClick={() => c.setPage(page + 1)}>Next</button>
          </>
        )}
      </div>
    </div>
  );
}

function SearchBox({ c }: { c: C }) {
  const [text, setText] = useState(c.filters.q);
  const q = c.filters.q, search = c.search;
  useEffect(() => { setText((now) => (now.trim() === q ? now : q)); }, [q]);
  // the list is asked for 300 ms after the last key
  useEffect(() => {
    if (text.trim() === q) return;
    const timer = setTimeout(() => { search(text.trim()); }, 300);
    return () => clearTimeout(timer);
  }, [text, q, search]);
  return <input type="search" placeholder="Search the address, for example /orders" aria-label="Search requests" value={text} onChange={(e) => setText(e.target.value)} />;
}

export function Requests(props: Shared) {
  const c = useRequests(props);
  const { info, filters } = c;
  if (c.open) return <RequestDetail c={c} request={c.open} />;
  const oldest = info && info.oldestReceived ? new Date(new Date(info.oldestReceived).getTime() + info.days * DAY_MS) : null;
  const count = (field: string) => info && info[field];
  return (
    <div className="rpage">
      <div className="rhead">
        <div><h1>Requests</h1><span className="muted">{"What clients sent to " + c.app + ". Stored by default, so you can open them and see what went wrong."}</span></div>
      </div>
      {info && (
        <>
          <Banner c={c} info={info} />
          <div className="rfacts">
            <span>{plural(info.count, "request") + " stored, kept " + info.days + " days" + (oldest ? ", the oldest expire " + dateTime(oldest) : "") + ". Expired requests are deleted."}</span>
            {everywhere(c.me) && <KeepDays c={c} info={info} />}
          </div>
          {info.count > 0 && advanced() && <CheckPanel c={c} />}
          <QueriesPanel c={c} />
          <LimitsPanel c={c} info={info} />
        </>
      )}
      <div className="all">
        <aside className="panel filters">
          <h4>Time</h4>
          <FilterRow c={c} field="within" value={String(3600000)} label="Last hour" count={count("lastHour")} />
          <FilterRow c={c} field="within" value={String(DAY_MS)} label="Last 24 hours" count={count("lastDay")} />
          <FilterRow c={c} field="within" value="" label="Everything kept" count={count("count")} />
          <h4>Status</h4>
          <FilterRow c={c} field="status" value="ok" label="2xx and 3xx" count={count("ok")} />
          <FilterRow c={c} field="status" value="4xx" label="4xx" count={count("clientErrors")} />
          <FilterRow c={c} field="status" value="5xx" label="5xx" count={count("serverErrors")} />
          <h4>Why it deserves a look</h4>
          <FilterRow c={c} field="status" value="error" label="Ended in an exception" count={count("exceptions")} />
          <FilterRow c={c} field="status" value="slow" label={"Slow, over " + (info ? info.slowMs : 800) + " ms"} count={count("slow")} />
          <FilterRow c={c} field="status" value="picked" label="Picked, kept longer" count={count("picked")} />
          <h4>Method</h4>
          <FilterRow c={c} field="method" value="GET" label="GET" />
          <FilterRow c={c} field="method" value="POST" label="POST" />
          <FilterRow c={c} field="method" value="PUT" label="PUT" />
          <FilterRow c={c} field="method" value="DELETE" label="DELETE" />
          {(filters.status || filters.method || filters.q || filters.within) && <button type="button" className="small" onClick={() => c.clearFilters()}>Clear filters</button>}
        </aside>
        <section className="panel list">
          <div className="tools"><SearchBox c={c} /></div>
          <RequestList c={c} />
        </section>
      </div>
    </div>
  );
}
