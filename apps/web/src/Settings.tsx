import { useCallback, useEffect, useState, type FormEvent } from "react";
import { themeChoice, type ThemeChoice } from "@lupa/core";
import { api, mem } from "./lupa";
import type { Shared } from "./shared";
import { Dline } from "./DrawerLine";
import { SettingsMasking, type Rules } from "./SettingsMasking";

interface Person { name: string; apps: string[]; write?: boolean }

const signedWithPassword = (): boolean => { try { return (sessionStorage.getItem("lupa.session") ?? "").startsWith("s_"); } catch { return false; } };

function applyChoice(choice: ThemeChoice) {
  mem.set("lupa.theme", choice);
  if (choice === "system") document.documentElement.removeAttribute("data-theme");
  else document.documentElement.dataset.theme = choice;
}

function Appearance() {
  const [choice, setChoice] = useState<ThemeChoice>(() => themeChoice(mem));
  return (
    <section className="setpart appearance">
      <h2>Appearance</h2>
      <p className="hint">Follow your system light or dark setting, or choose one. Your choice is remembered on this device.</p>
      <div className="seg">
        {([["system", "System"], ["light", "Light"], ["dark", "Dark"]] as [ThemeChoice, string][]).map(([value, text]) => (
          <button type="button" key={value} data-theme-choice={value} aria-pressed={choice === value} onClick={() => { applyChoice(value); setChoice(value); }}>{text}</button>
        ))}
      </div>
    </section>
  );
}

function Account({ name }: { name: string }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [result, setResult] = useState("");
  const [ok, setOk] = useState(false);
  return (
    <section className="setpart">
      <h2>Your account</h2>
      <p className="hint">{"Signed in as " + name + ". Changing your password signs you out everywhere else."}</p>
      {!signedWithPassword() ? <div className="empty">You are signed in with a token that was given when the server started. It has no password to change here.</div> : (
        <>
          <form className="form personform" onSubmit={async (event: FormEvent) => {
            event.preventDefault();
            setOk(false);
            if (next !== again) { setResult("The two new passwords are not the same."); return; }
            try {
              await api.send("/me/password", "POST", { current, password: next });
              setCurrent(""); setNext(""); setAgain("");
              setOk(true);
              setResult("Your password is changed. Your other sessions are signed out.");
            } catch (failure) { setResult((failure as Error).message); }
          }}>
            <label>Current password<input type="password" required autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} /></label>
            <label>New password (at least 8 characters)<input type="password" required minLength={8} autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} /></label>
            <label>New password again<input type="password" required minLength={8} autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} /></label>
            <button type="submit" className="primary">Change password</button>
          </form>
          <p className={"problem" + (ok ? " ok" : "")} id="account-result" role="status">{result}</p>
        </>
      )}
    </section>
  );
}

function ResetForm({ name, onDone }: { name: string; onDone(note: string): void }) {
  const [password, setPassword] = useState("");
  const [result, setResult] = useState("");
  return (
    <form className="form resetform" onSubmit={async (event) => {
      event.preventDefault();
      try {
        await api.send("/people/" + encodeURIComponent(name) + "/password", "POST", { password });
        onDone("The password of " + name + " is changed. " + name + " is signed out everywhere.");
      } catch (failure) { setResult((failure as Error).message); }
    }}>
      <label>{"New password for " + name}<input type="password" required minLength={8} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
      <div className="row"><button type="submit" className="primary">Set password</button><button type="button" onClick={() => onDone("")}>Cancel</button></div>
      <p className="hint">{name + " is signed out everywhere and signs in again with the new password."}</p>
      <p className="problem" role="status">{result}</p>
    </form>
  );
}

function People({ me, appNames, people, reload }: { me: Shared["me"]; appNames: string[]; people: Person[] | null; reload(): void }) {
  const [resetting, setResetting] = useState<string | null>(null);
  const [result, setResult] = useState("");
  const [good, setGood] = useState(false);
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState("change");
  const [everything, setEverything] = useState(true);
  const [choose, setChoose] = useState<string[]>([]);
  const known = Array.from(new Set(appNames.concat((people || []).flatMap((person) => person.apps)))).sort();
  return (
    <section className="setpart">
      <h2>People</h2>
      <p className="hint">Everyone who can sign in here with a name and a password.</p>
      <div className="peoplelist">
        {!people ? <div className="empty">Loading…</div> : (
          <>
            <Dline columns="c-people" head cells={["Name", "Sees", "", ""]} />
            {people.map((person) => (
              <div key={person.name} style={{ display: "contents" }}>
                <Dline columns="c-people" cells={[
                  person.name, person.apps.length ? person.apps.join(", ") : "every application", person.write === false ? "can look, cannot change" : "",
                  <span className="rowactions">
                    <button type="button" className="small" disabled={person.name === me.name} aria-label={"Set a new password for " + person.name} aria-expanded={resetting === person.name}
                      onClick={() => setResetting(resetting === person.name ? null : person.name)}>Set password</button>
                    <button type="button" className="small" disabled={person.name === me.name} aria-label={"Remove " + person.name}
                      onClick={async () => {
                        try { await api.send("/people/" + encodeURIComponent(person.name), "DELETE"); } catch (failure) { setGood(false); setResult((failure as Error).message); }
                        reload();
                      }}>Remove</button>
                  </span>
                ]} />
                {resetting === person.name && <ResetForm name={person.name} onDone={(note) => { setResetting(null); if (note) { setGood(true); setResult(note); } reload(); }} />}
              </div>
            ))}
          </>
        )}
      </div>
      <h3>Add a person</h3>
      <form className="form personform" onSubmit={async (event) => {
        event.preventDefault();
        setGood(false);
        if (!everything && choose.length === 0) { setResult("Pick at least one application, or choose every application."); return; }
        try {
          await api.send("/people", "POST", { name: name.trim(), password, write: role === "change", apps: everything ? [] : choose });
          setResult(""); setName(""); setPassword("");
          reload();
        } catch (failure) { setResult((failure as Error).message); }
      }}>
        <label>Name<input required autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label>Password<input type="password" required minLength={8} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        <label>Role<select value={role} onChange={(e) => setRole(e.target.value)}>
          <option value="change">Can look and change watches</option>
          <option value="look">Can only look</option>
        </select></label>
        <fieldset className="access">
          <legend>Access</legend>
          <label className="check"><input type="radio" name="access" checked={everything} onChange={() => setEverything(true)} /> Every application, including ones that connect later</label>
          <label className="check"><input type="radio" name="access" checked={!everything} onChange={() => setEverything(false)} /> Only these applications <span className="muted">{choose.length ? choose.length + " selected" : "none selected"}</span></label>
          <div className="applist" hidden={everything}>
            {known.length === 0 && <span className="muted">No application has connected yet.</span>}
            {known.map((application) => (
              <label className="check" key={application}>
                <input type="checkbox" checked={choose.includes(application)} onChange={(e) => setChoose(e.target.checked ? choose.concat(application) : choose.filter((item) => item !== application))} /> {application}
              </label>
            ))}
          </div>
        </fieldset>
        <button type="submit" className="primary">Add person</button>
      </form>
      <p className={"problem" + (good && result ? " ok" : "")} id="people-result" role="status">{result}</p>
    </section>
  );
}

export function Settings(props: Shared) {
  const { me, apps } = props;
  const admin = Boolean((me as { allApplications?: boolean }).allApplications && me.write);
  const [tab, setTab] = useState<"masking" | "people" | "account">("masking");
  const [rules, setRules] = useState<Rules | null>(null);
  const [people, setPeople] = useState<Person[] | null>(null);
  const [failure, setFailure] = useState("");

  const load = useCallback(async () => {
    setFailure("");
    try { setRules(await api.get<Rules>("/settings/masking")); } catch (f) { setFailure("Could not load: " + (f as Error).message); }
    if (admin) { try { setPeople(await api.get<Person[]>("/people")); } catch { setPeople([]); } }
  }, [admin]);
  useEffect(() => { load(); }, [load]);

  return (
    <div className="settings" id="settings-page">
      <div className="sethead">
        <h1>Settings</h1>
        <div className="settabs">
          {([["masking", "What is hidden"], ["people", "People"], ["account", "Your account"]] as const).map(([value, text]) => (
            <button type="button" className="settab" key={value} aria-selected={tab === value} onClick={() => setTab(value)}>{text}</button>
          ))}
        </div>
      </div>
      <Appearance />
      {tab === "people"
        ? (admin ? <People me={me} appNames={apps.map((item) => item.app)} people={people} reload={load} />
          : <section className="setpart"><h2>People</h2><p className="hint">Everyone who can sign in here with a name and a password.</p><div className="empty">Only someone who can see and change every application manages people.</div></section>)
        : tab === "account" ? <Account name={me.name} />
        : <SettingsMasking admin={admin} rules={rules} failure={failure} onRules={setRules} />}
    </div>
  );
}
