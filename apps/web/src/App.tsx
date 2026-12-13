import { useCallback, useEffect, useRef, useState } from "react";
import type { View } from "@lupa/core";
import { fromHash, themeChoice, themeIsDark, themeLabel, toHash, type ThemeChoice } from "@lupa/core";
import { api, mem, setToken, type AppInfo, type Me, type Probe } from "./lupa";
import { SignIn } from "./SignIn";
import { Logo } from "./Logo";
import { ClassView } from "./ClassView";
import { Home } from "./Home";
import { Requests } from "./Requests";
import { AllWatches } from "./AllWatches";
import { Connect } from "./Connect";
import { Settings } from "./Settings";
import { Drawer } from "./Drawer";
import { Finder } from "./Finder";
import type { Shared } from "./shared";

function applyTheme(choice: ThemeChoice) {
  if (choice === "system") document.documentElement.removeAttribute("data-theme");
  else document.documentElement.dataset.theme = choice;
}

export function App() {
  const [token, setTokenState] = useState<string | null>(() => { try { return sessionStorage.getItem("lupa.session"); } catch { return null; } });
  const [message, setMessage] = useState("");
  const [me, setMe] = useState<Me | null>(null);
  const [apps, setApps] = useState<AppInfo[]>([]);
  const [probes, setProbes] = useState<Probe[]>([]);
  const [app, setApp] = useState("");
  const [view, setView] = useState<View>(() => fromHash(location.hash));
  const [status, setStatus] = useState("");
  const [drawer, setDrawer] = useState<null | "instances" | "history">(null);
  const [choice, setChoice] = useState<ThemeChoice>(() => themeChoice(mem));
  const [systemDark, setSystemDark] = useState(() => window.matchMedia("(prefers-color-scheme: dark)").matches);

  useEffect(() => {
    const query = window.matchMedia("(prefers-color-scheme: dark)");
    const on = () => setSystemDark(query.matches);
    query.addEventListener("change", on);
    return () => query.removeEventListener("change", on);
  }, []);
  useEffect(() => applyTheme(choice), [choice]);
  const dark = themeIsDark(choice, systemDark);

  const signOut = useCallback((text?: string) => {
    setToken(null); setTokenState(null); setMe(null); setMessage(text ?? "");
    try { sessionStorage.removeItem("lupa.session"); } catch { /* nothing kept */ }
  }, []);

  const known = useRef<Set<string> | null>(null);
  const viewName = useRef("");
  viewName.current = view.name;
  const refresh = useCallback(async () => {
    try {
      const list = await api.get<AppInfo[]>("/apps");
      setApps(list);
      const fresh = known.current ? list.filter((a) => !known.current!.has(a.app)) : [];
      known.current = new Set(list.map((a) => a.app));
      const joined = viewName.current === "connect" || viewName.current === "home" ? fresh[fresh.length - 1]?.app : undefined;
      setApp((current) => joined ?? (list.some((a) => a.app === current) ? current : list[0]?.app ?? ""));
      setProbes(await api.get<Probe[]>("/probes"));
      setStatus("");
    } catch (failure) {
      if ((failure as { status?: number }).status === 401) { signOut("Please sign in again."); return; }
      setStatus("Lost contact with the server: " + (failure as Error).message);
    }
  }, [signOut]);

  useEffect(() => {
    if (!token) return;
    setToken(token);
    let live = true;
    api.get<Me>("/me").then((who) => {
      if (!live) return;
      setMe(who);
      try { sessionStorage.setItem("lupa.session", token); } catch { /* stays for this page only */ }
      refresh();
    }).catch((failure) => { if (live) signOut(failure.status === 401 ? "That token was not accepted." : "Could not reach the server: " + failure.message); });
    const timer = setInterval(refresh, 4000);
    return () => { live = false; clearInterval(timer); };
  }, [token, refresh, signOut]);

  useEffect(() => {
    const on = () => setView(fromHash(location.hash));
    window.addEventListener("popstate", on);
    window.addEventListener("hashchange", on);
    return () => { window.removeEventListener("popstate", on); window.removeEventListener("hashchange", on); };
  }, []);

  const go = useCallback((next: View) => {
    const hash = toHash(next);
    if (location.hash !== hash) history.pushState(null, "", hash);
    setView(next);
  }, []);

  if (!token || !me) return <SignIn message={message} onToken={(value) => { setMessage(""); setTokenState(value); }} />;

  const current = apps.find((a) => a.app === app);
  const online = current ? current.agents.filter((a) => a.online).length : 0;
  const label = themeLabel(dark);
  const shared: Shared = { app, me, probes, apps, go, setStatus, refresh };

  return (
    <div className="app">
      <header className="top">
        <a className="brand" href="#/" aria-label="Lupa, home"><Logo /></a>
        <select aria-label="Application" value={app} onChange={(e) => { setApp(e.target.value); go({ name: "home" }); }}>
          {apps.map((a) => <option key={a.app} value={a.app}>{a.app}</option>)}
        </select>
        <button type="button" className="small" title="Connect another application" onClick={() => go({ name: "connect" })}>+ Connect</button>
        <button type="button" className="small" title="Requests this application has served" onClick={() => go({ name: "requests" })}>Requests</button>
        <button type="button" className={"health" + (online === 0 ? " down" : "")} onClick={() => setDrawer("instances")}>
          {online === 0 ? "no program connected" : online + (online === 1 ? " program connected" : " programs connected")}
        </button>
        {view.name !== "home" && view.name !== "settings" && <Finder {...shared} />}
        <span className="who">{me.write ? me.name : me.name + " (can look, cannot change)"}</span>
        <button type="button" id="theme" className="small" title={label} aria-label={label} onClick={() => { const next = dark ? "light" : "dark"; mem.set("lupa.theme", next); setChoice(next); }}>{dark ? "Light" : "Dark"}</button>
        <button type="button" className="small" title="People and what is hidden" onClick={() => go({ name: "settings" })}>Settings</button>
        <button type="button" className="iconbtn" aria-label="Instances and history" onClick={() => setDrawer("instances")}>
          <svg viewBox="0 0 20 20" aria-hidden="true"><rect x="3" y="4" width="14" height="12" rx="2" /><path d="M12 4v12" /></svg>
        </button>
      </header>
      {drawer && <Drawer {...shared} tab={drawer} onTab={setDrawer} onClose={() => setDrawer(null)} onSignOut={() => { setDrawer(null); signOut(); }}
        who={me.write ? me.name : me.name + " (can look, cannot change)"} />}
      <p className="problem bar" role="status" aria-live="polite">{status}</p>
      <div className="view">
        {view.name === "class" ? (
          <ClassView key={app + "/" + view.className} app={app} className={view.className} watchId={view.watchId} me={me} probes={probes} apps={apps}
            onOpen={(className, watchId) => go({ name: "class", className, watchId })}
            onChanged={refresh} onStatus={setStatus} onAll={() => go({ name: "all" })} />
        ) : view.name === "home" ? (
          <Home app={app} probes={probes} me={me} onOpen={(className, watchId) => go({ name: "class", className, watchId })}
            onAll={() => go({ name: "all" })} onRequests={() => go({ name: "requests" })}
            onStop={async (p) => { try { await api.send("/probes/" + encodeURIComponent(p.id), "DELETE"); } catch (f) { setStatus("Could not stop it: " + (f as Error).message); } await refresh(); }} />
        ) : view.name === "requests" ? <Requests {...shared} />
          : view.name === "all" ? <AllWatches {...shared} />
          : view.name === "connect" ? <Connect {...shared} />
          : <Settings {...shared} />}
      </div>
    </div>
  );
}
