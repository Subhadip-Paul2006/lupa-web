import { useEffect, useState } from "react";
import { api } from "./lupa";
import type { Shared } from "./shared";
import { Dline } from "./DrawerLine";

interface Agent { online: boolean; agent?: string; host?: string; pid?: number; commit?: string }
interface AuditRow { time: string; user: string; action: string; detail: string }

const words: Record<string, string> = {
  "probe.create": "started watching", "probe.delete": "stopped watching", "events.read": "looked at captured values",
  "account.create": "added a person", "account.delete": "removed a person", "masking.update": "changed what is hidden"
};
const clock = (iso: string) => { const date = new Date(iso); return isNaN(date.getTime()) ? String(iso || "") : date.toLocaleTimeString([], { hour12: false }); };

/** Instances and History. `tab` is the open tab; `onClose` closes it; `onSignOut` signs out (the drawer foot has the button). */
export function Drawer(props: Shared & { tab: "instances" | "history"; onTab(tab: "instances" | "history"): void; onClose(): void; onSignOut(): void; who: string }) {
  const { tab, onTab, onClose, onSignOut, who, apps, go, setStatus, refresh } = props;
  const [audit, setAudit] = useState<AuditRow[] | null>(null);
  const [failure, setFailure] = useState("");

  useEffect(() => {
    const on = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    document.addEventListener("keydown", on);
    return () => document.removeEventListener("keydown", on);
  }, [onClose]);

  useEffect(() => {
    if (tab !== "history") return;
    let live = true;
    setAudit(null); setFailure("");
    api.get<AuditRow[]>("/audit?limit=200").then((rows) => { if (live) setAudit([...rows].reverse()); })
      .catch((f: { status?: number; message: string }) => { if (live) setFailure(f.status === 403 ? "Only people who can see every application can read the history." : "Could not load: " + f.message); });
    return () => { live = false; };
  }, [tab]);

  const leave = async (agentId: string | undefined, label: string) => {
    if (!window.confirm("Disconnect " + label + "? Its watches are removed and it stops reporting. The program itself keeps running, and you can connect it again.")) return;
    try {
      await api.send("/discover", "POST", { disconnect: agentId });
      setStatus(label + " is disconnected.");
      await new Promise((wait) => setTimeout(wait, 2500));   // the instance hears about it on its next call
      await refresh();
    } catch (f) { setStatus("Could not disconnect: " + (f as Error).message); }
  };

  return (
    <>
      <div className="scrim" onClick={onClose} />
      <div className="drawer" role="dialog" aria-label="Instances and history">
        <div className="drawer-head">
          <div className="tabs">
            <button type="button" className="tab" data-tab="instances" aria-selected={tab === "instances"} onClick={() => onTab("instances")}>Instances</button>
            <button type="button" className="tab" data-tab="history" aria-selected={tab === "history"} onClick={() => onTab("history")}>History</button>
          </div>
          <button type="button" id="close-settings" className="iconbtn" aria-label="Close" onClick={onClose}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5 5 15" /></svg></button>
        </div>
        <div className="drawer-body">
          {tab === "instances" ? (
            <div id="pane-instances">
              <p className="hint">Every running copy of an application that has the Lupa agent.</p>
              <div id="apps">
                {apps.length === 0 && <div className="empty">No application has connected yet.</div>}
                <button type="button" className="primary" onClick={() => { onClose(); go({ name: "connect" }); }}>Connect an application</button>
                {apps.map((app) => (app.agents as Agent[]).map((agent, index) => (
                  <Dline key={app.app + "/" + (agent.agent ?? index)} columns="c-inst" cells={[
                    <i className={"dot " + (agent.online ? "mth" : "err")} />, app.app,
                    <span className="mono muted">{agent.host + ", process " + agent.pid + (agent.commit ? ", commit " + agent.commit : "")}</span>,
                    agent.online ? "running" : "not responding",
                    agent.online ? <button type="button" className="small" disabled={!props.me.write} title={props.me.write ? undefined : "You can only look, so Disconnect is off. Ask an administrator for the role Can look and change watches."} onClick={() => leave(agent.agent, app.app + " on " + agent.host)}>Disconnect</button> : <span />
                  ]} />
                )))}
              </div>
            </div>
          ) : (
            <div id="pane-history">
              <p className="hint">Who started and stopped what, and who looked at captured values.</p>
              <div id="audit">
                {failure ? <div className="empty">{failure}</div> : audit && (
                  <>
                    <Dline columns="c-audit" head cells={["Time", "Who", "Did what", "Details"]} />
                    {audit.map((row, index) => (
                      <Dline key={index} columns="c-audit" cells={[<span className="mono muted">{clock(row.time)}</span>, row.user, words[row.action] || row.action, <span className="mono muted">{row.detail}</span>]} />
                    ))}
                  </>
                )}
              </div>
            </div>
          )}
        </div>
        <div className="drawer-foot"><span id="who2" className="who">{who}</span><button type="button" id="disconnect" onClick={onSignOut}>Sign out</button></div>
      </div>
    </>
  );
}
