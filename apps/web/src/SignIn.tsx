import { useEffect, useState } from "react";
import { serverBase, setToken, url } from "./lupa";
import { Logo } from "./Logo";

export function SignIn({ onToken, message }: { onToken: (token: string) => void; message: string }) {
  const [setup, setSetup] = useState(false);
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [raw, setRaw] = useState("");
  const [status, setStatus] = useState(message);
  const [server, setServer] = useState(serverBase());
  const [ownServer, setOwnServer] = useState(true);   // false: this page is not served by a Lupa server, so its address is asked for

  useEffect(() => { setStatus(message); }, [message]);
  useEffect(() => {
    fetch(url("/session")).then((r) => r.json()).then((first) => { setSetup(Boolean(first.firstAccountNeeded)); setOwnServer(serverBase() === ""); })
      .catch(() => { setOwnServer(false); });
  }, [server]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const body: Record<string, string> = { name: name.trim(), password };
    if (setup) body.setupCode = code.trim();
    try {
      const response = await fetch(url("/session"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const answer = await response.json();
      if (!response.ok) { setStatus(response.status === 401 ? "The name or the password is not right." : answer.error); return; }
      setPassword("");
      setToken(answer.token);
      onToken(answer.token);
    } catch (failure) { setStatus("Could not reach the server: " + (failure as Error).message); }
  }

  return (
    <main className="signin">
      <div className="door">
        <div className="brand big"><Logo /></div>
        <h1>{setup ? "Create the first account" : "Sign in"}</h1>
        <p className="sub">See what your running code is doing, line by line. No new build and no restart.</p>
        <form onSubmit={submit}>
          {(!ownServer || server !== "") && (
            <label>Lupa server address
              <input value={server} placeholder="http://127.0.0.1:7500" aria-label="Lupa server address" autoComplete="off"
                onChange={(e) => { const v = e.target.value.trim().replace(/\/+$/, ""); setServer(v); try { localStorage.setItem("lupa.server", v); } catch { /* kept for this visit only */ } }} />
            </label>
          )}
          <label>Name <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="username" required /></label>
          <label>Password <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required /></label>
          {setup && <label>Setup code, printed in the server's output <input value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" /></label>}
          <button type="submit" className="primary">{setup ? "Create account" : "Sign in"}</button>
        </form>
        <p className="problem" role="status" aria-live="polite">{status}</p>
        <details>
          <summary>Use an access token instead</summary>
          <form onSubmit={(e) => { e.preventDefault(); if (raw.trim()) { setToken(raw.trim()); onToken(raw.trim()); } }}>
            <label>Access token <input type="password" value={raw} onChange={(e) => setRaw(e.target.value)} autoComplete="off" /></label>
            <button type="submit">Sign in with the token</button>
          </form>
        </details>
      </div>
    </main>
  );
}
