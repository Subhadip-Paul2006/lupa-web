import type { Probe, Run } from "@lupa/core";
import { plural, shortClass, state } from "@lupa/core";

const clock = (iso: string) => { const d = new Date(iso); return isNaN(d.getTime()) ? iso : d.toLocaleTimeString([], { hour12: false }); };

interface Props {
  probe: Probe;
  runs: Run[];
  current: Run | null;
  mode: "path" | "latest";
  className: string;
  onMode(mode: "path" | "latest"): void;
  onPick(run: Run): void;
  fold?: React.ReactNode;
}

/** The runs of a block watch, or the errors of an exception watch. */
export function RunsPanel({ probe, runs, current, mode, className, onMode, onPick, fold }: Props) {
  const block = probe.kind !== "exception" && probe.endLine > probe.line;
  const heading = block ? "Runs through lines " + probe.line + "–" + probe.endLine : "Errors caught";
  if (runs.length === 0) {
    return <aside className="panel runs"><div className="ptitle"><span>{heading}</span><small>0</small>{fold}</div><div className="empty">{state(probe).text}</div></aside>;
  }
  if (block) {
    const groups = new Map<string, Run[]>();
    for (const run of runs) { const list = groups.get(run.key!) ?? []; list.push(run); groups.set(run.key!, list); }
    const union = [...new Set(runs.flatMap((r) => r.path!))].sort((a, b) => a - b);
    const label = (run: Run) => {
      const skipped = union.filter((n) => !run.path!.includes(n));
      return skipped.length === 0 ? "All " + union.length + " lines ran" : (skipped.length === 1 ? "Line " : "Lines ") + skipped.join(", ").replace(/, (\d+)$/, " and $1") + " did not run";
    };
    const row = (run: Run, count: number) => (
      <button type="button" key={run.id + count} className="pathbtn" onClick={() => onPick(run)}
        aria-current={Boolean(current && (mode === "path" ? current.key === run.key : current === run))}>
        <span className="row1">
          <span className="strip">{union.map((n) => <i key={n} className={run.path!.includes(n) ? undefined : "off"} />)}</span>
          <b>{count ? plural(count, "run") : clock(run.time)}</b>
        </span>
        <span className="lbl">{label(run)}</span>
        <span className="row3"><span>{count ? "latest " + clock(run.time) : run.host}</span><em>{run.result ? run.result.name + " " + run.result.value : ""}</em></span>
      </button>
    );
    const ordered = [...groups.values()].sort((a, b) => b.length - a.length);
    return (
      <aside className="panel runs">
        <div className="ptitle"><span>{heading}</span><small>{runs.length.toLocaleString()}</small>{fold}</div>
        <div className="seg">
          <button type="button" aria-pressed={mode === "path"} onClick={() => onMode("path")}>By path, {groups.size}</button>
          <button type="button" aria-pressed={mode === "latest"} onClick={() => onMode("latest")}>Latest {Math.min(200, runs.length)}</button>
        </div>
        <div className="stack">
          {mode === "path"
            ? ordered.map((members) => row(members.find((r) => r.focal) ?? members[members.length - 1], members.length))
            : [...runs].reverse().slice(0, 200).map((r) => row(r, 0))}
        </div>
        {current && current.story && current.story.steps.length > 1 && (
          <div className="steps">
            <span className="lbl"><span className="mono">{current.story.name}</span> in this run</span>
            <div className="seq">
              {current.story.steps.map((step, i) => (
                <span key={i} style={{ display: "contents" }}>
                  {i > 0 && <span className="arrow">→</span>}
                  <span className={"st" + (i === current.story!.steps.length - 1 ? " last" : "")}><b>{step.value}</b><small>line {step.line}</small></span>
                </span>
              ))}
            </div>
          </div>
        )}
      </aside>
    );
  }
  const simple = shortClass(className).split("$")[0];
  const elsewhere = current ? current.frames.filter((f) => f.where.split(".")[0] !== simple) : [];
  return (
    <aside className="panel runs">
      <div className="ptitle"><span>{heading}</span><small>{runs.length.toLocaleString()}</small>{fold}</div>
      <div className="stack">
        {[...runs].reverse().slice(0, 200).map((run) => (
          <button type="button" key={run.id} className="pathbtn" onClick={() => onPick(run)} aria-current={current === run}>
            <span className="row1"><span className="lbl err">{run.what}</span><b>{clock(run.time)}</b></span>
            <span className="row3"><span>{run.frames.map((f) => f.where).join("  ←  ")}</span></span>
          </button>
        ))}
      </div>
      {elsewhere.length > 0 && (
        <div className="steps">
          <span className="lbl">It also passed through other classes:</span>
          {elsewhere.map((f) => <span key={f.where} className="mono muted">{f.where}</span>)}
        </div>
      )}
    </aside>
  );
}
