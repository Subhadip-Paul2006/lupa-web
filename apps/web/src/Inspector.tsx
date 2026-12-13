import { useEffect, useState } from "react";
import type { Probe, Run } from "@lupa/core";
import { state } from "@lupa/core";
import { api, type Me } from "./lupa";
import { ValueTree } from "./ValueTree";

/** The Variables panel of a line watch: everything the chosen capture holds, in a tree beside the code. */
export function Inspector({ probe, runs, current, me, setStatus, fold }: { probe: Probe; runs: Run[]; current: Run | null; me: Me; setStatus(text: string): void; fold?: React.ReactNode }) {
  const [query, setQuery] = useState("");
  const [nothingHidden, setNothingHidden] = useState(false);
  useEffect(() => {
    let live = true;
    api.get<{ names?: string[]; bodyNames?: string[]; shapes?: Record<string, boolean> }>("/settings/masking").then((r) => live && setNothingHidden((r.names ?? []).length === 0 && (r.bodyNames ?? []).length === 0 && !Object.values(r.shapes ?? {}).some(Boolean))).catch(() => {});
    return () => { live = false; };
  }, []);
  const [openAll, setOpenAll] = useState<{ n: number; open: boolean } | null>(null);
  if (runs.length === 0) {
    return <aside className="panel runs inspector"><div className="ptitle"><span>Variables</span><small>0</small>{fold}</div><div className="empty">{state(probe).text}</div></aside>;
  }
  if (!current) return <aside className="panel runs inspector"><div className="ptitle"><span>Variables</span><small>{runs.length.toLocaleString()}</small>{fold}</div><div className="empty">Pick a capture.</div></aside>;
  return (
    <aside className="panel runs inspector">
      <div className="ptitle"><span>Variables</span><small>{runs.length.toLocaleString()}</small>{fold}</div>
      <div className="ttools">
        <input className="tsearch" type="search" placeholder="Find a variable or a value" aria-label="Find a variable or a value" value={query} onChange={(e) => setQuery(e.target.value)} />
        <button type="button" className="small" onClick={() => setOpenAll((c) => ({ n: (c?.n ?? 0) + 1, open: true }))}>Open all</button>
        <button type="button" className="small" onClick={() => setOpenAll((c) => ({ n: (c?.n ?? 0) + 1, open: false }))}>Close all</button>
      </div>
      <p className="lbl">Values before line {current.frames[0].line} ran.</p>
      <div className="thead2" aria-hidden="true"><span>Name</span><span>Value</span></div>
      <ValueTree rootId={probe.id + "/" + current.id} vals={[...current.frames[0].vals]} query={query} me={me} setStatus={setStatus} command={openAll} />
      {nothingHidden && <p className="hint">Nothing is hidden on this server. Choose what to hide in <a href="#/settings">Settings</a>.</p>}
    </aside>
  );
}
