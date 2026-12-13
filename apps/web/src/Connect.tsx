import { useCallback, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { api } from "./lupa";
import type { Shared } from "./shared";

interface Found {
  refused?: string;
  key?: string;
  host?: string;
  enabled?: boolean;
  available?: boolean;
  why?: string;
  processes?: Proc[];
  hosts?: Machine[];
}
interface Proc {
  pid: number; name: string; app: string; language?: string; joinable?: boolean; worker?: boolean; connected?: boolean;
  version?: string; detail?: string; at?: string; machine?: string; inner?: number; started?: string; host?: string;
}
interface Machine { id: string; host: string; available?: boolean; why?: string; user?: string; processes?: Proc[] }
interface Joining { id: string; note: string; failed?: boolean }

/** A program is known by the machine it runs on and its process number there. */
const idOf = (p: Proc) => (p.host || "") + "#" + p.pid;

const began = (iso?: string) => {
  const date = new Date(iso ?? "");
  return isNaN(date.getTime()) ? "" : ", started " + date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
};

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

function PTitle({ text }: { text: string }) {
  return <div className="ptitle"><span>{text}</span></div>;
}

function CopyBox({ text }: { text: string }) {
  const [label, setLabel] = useState("Copy");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  return (
    <div className="copybox">
      <pre className="mono">{text}</pre>
      <button type="button" className="small" onClick={() => {
        navigator.clipboard.writeText(text).then(
          () => { setLabel("Copied"); if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(() => setLabel("Copy"), 1500); },
          () => setLabel("Select and copy"));
      }}>{label}</button>
    </div>
  );
}

type Way = [id: string, label: string, note: string, command: string | null];
const PY = "Needs Python 3.12 or newer. ";
const WAYS: [string, Way[]][] = [
  ["Java and Kotlin", [
    ["jar", "Jar: Spring Boot, Quarkus, Micronaut, Ktor, Kotlin", "Build the jar as you always do and put lupa run in front of the command you already use. Nothing else changes.", "java -jar target/my-app.jar"],
    ["maven", "Maven", "Works, but Maven's own JVM may show up in the list as well. For a clean list build the jar and use the jar option.", "mvn spring-boot:run"],
    ["gradle", "Gradle", "Works, but Gradle's own JVM may show up as well. For a clean list build the jar and use the jar option.", "./gradlew bootRun"],
    ["tomcat", "Tomcat", "Start Tomcat in the foreground through lupa run. Every web application inside it is covered.", "./bin/catalina.sh run"],
    ["starter", "Spring Boot starter, in the build", "If you would rather have it in the project: add the starter and two lines to application.properties. No start command changes, and it does not matter where the program runs.", null],
  ]],
  ["Python", [
    ["script", "Script", PY + "Put lupa run in front of the command you already use.", "python app.py"],
    ["django", "Django", PY + "The development server. In production use the gunicorn option.", "python manage.py runserver"],
    ["flask", "Flask", PY + "The development server. In production use the gunicorn option.", "flask run"],
    ["fastapi", "FastAPI, Starlette, any ASGI server", PY, "uvicorn main:app --workers 4"],
    ["gunicorn", "gunicorn: Django, Flask in production", PY, "gunicorn app:app --workers 4"],
    ["celery", "Celery", PY + "Start each worker through lupa run.", "celery -A tasks worker"],
  ]],
  ["Something else", [
    ["other", "Any command or script", "Whatever starts your program, even a shell script that starts several. Lupa joins every Java and Python program it starts.", "./start.sh"],
    ["env", "Settings in variables", "Set these once, for example in a service file, and the command gets shorter.", null],
  ]],
];
const PLACES: [string, string][] = [["machine", "This machine or a server"], ["docker", "Docker (Dockerfile)"], ["compose", "Docker Compose"], ["k8s", "Kubernetes"]];

// What was typed for each process, kept while the screen is left and come back to.
const NAMES: Record<string, string> = {};

function Pick({ options, value, onChange }: { options: [string, string][]; value: string; onChange(v: string): void }) {
  return (
    <select className="waypick" value={value} onChange={(e) => onChange(e.target.value)}>
      {options.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
    </select>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="waygroup">{label}{children}</label>;
}

export function Connect({ apps, go, setStatus, refresh }: Shared) {
  const [found, setFound] = useState<Found | null>(null);
  const [way, setWay] = useState("jar");
  const [place, setPlace] = useState("machine");
  const [joining, setJoining] = useState<Joining | null>(null);
  const [, redraw] = useState(0);
  const live = useRef(true);
  const appsRef = useRef(apps);
  appsRef.current = apps;

  const loadFound = useCallback(async (): Promise<Found> => {
    let next: Found;
    try { next = await api.get<Found>("/discover"); } catch (failure) { next = { refused: (failure as Error).message, processes: [] }; }
    if (live.current) setFound(next);
    return next;
  }, []);

  // Looks for running programs now, and again every few seconds while this screen is open.
  useEffect(() => {
    live.current = true;
    loadFound();
    const timer = setInterval(loadFound, 4000);
    return () => { live.current = false; clearInterval(timer); };
  }, [loadFound]);

  // Which instance, if any, is the process in the list: the instances report their process number.
  const instanceOf = (p: Proc): { app: string; agent?: string } | null => {
    for (const a of apps) {
      for (const agent of a.agents) {
        if (agent.online && agent.pid === (p.inner || p.pid) && (!(p.at || p.machine) || agent.host === (p.at || p.machine))) return { app: a.app, agent: (agent as { agent?: string }).agent };
      }
    }
    return null;
  };

  async function join(p: Proc) {
    const id = idOf(p);
    const name = (NAMES[id] !== undefined ? NAMES[id] : p.app).trim();
    setJoining({ id, note: "Connecting " + p.name + "…" });
    try {
      await api.send("/discover", "POST", p.host ? { pid: p.pid, app: name, host: p.host } : { pid: p.pid, app: name });
      // On another machine the agent there picks the request up within a few seconds and reports back.
      let problem = "";
      const online = () => appsRef.current.some((a) => a.app === name && a.agents.some((g) => g.online && g.pid === (p.inner || p.pid)));
      for (let tries = 0; tries < 20 && live.current && !problem && !online(); tries++) {
        await pause(700);
        await refresh();
        if (p.host) {
          const now = await loadFound();
          const there = (now.hosts || []).find((h) => h.id === p.host);
          const mineNow = there && (there.processes || []).find((o) => o.pid === p.pid);
          problem = (mineNow && (mineNow as Proc & { problem?: string }).problem) || "";
        }
      }
      if (problem) throw new Error(problem);
      if (!live.current) return;
      setJoining(null);
      go({ name: "home" });
    } catch (failure) {
      if (live.current) setJoining({ id, note: (failure as Error).message, failed: true });
    }
  }

  async function leave(agentId: string | undefined, label: string) {
    if (!window.confirm("Disconnect " + label + "? Its watches are removed and it stops reporting. The program itself keeps running, and you can connect it again.")) return;
    try {
      await api.send("/discover", "POST", { disconnect: agentId });
      setStatus(label + " is disconnected.");
      await pause(2500);   // the instance hears about it on its next call
      if (!live.current) return;
      setFound(null);
      await refresh();
      await loadFound();
    } catch (failure) { setStatus("Could not disconnect: " + (failure as Error).message); }
  }

  const hero = (
    <div className="hero">
      <h1>{apps.length === 0 ? "Connect your first " : "Connect an "}<span>application</span></h1>
      <p>Pick a program that is already running, or start one with a line from below. Nothing is installed into your project and nothing changes in the program until you set a watch.</p>
    </div>
  );
  if (found === null) return <div className="home joining">{hero}<div className="empty">Looking for running programs…</div></div>;
  if (found.refused) return <div className="home joining">{hero}<div className="panelbox">{"Connecting applications needs an account that may change every application: " + found.refused}</div></div>;

  const key = found.key || "<the agent key>";
  const address = location.origin;
  // One box per machine: the server's own, then every machine where the Lupa agent runs.
  const machines: { title: string; id?: string; name?: string; ok?: boolean; why?: string; user?: string; processes: Proc[] }[] = [];
  if (found.enabled || (found.hosts || []).length === 0) {
    machines.push({ title: "Running on this machine" + (found.host ? " (" + found.host + ")" : ""), name: found.host, ok: found.enabled && found.available, why: found.why, processes: found.processes || [] });
  }
  for (const host of found.hosts || []) machines.push({ title: "Running on " + host.host, id: host.id, name: host.host, ok: host.available, why: host.why, user: host.user, processes: host.processes || [] });

  const flat = WAYS.flatMap(([, items]) => items);
  const current = flat.find((w) => w[0] === way) || flat[0];
  const group = WAYS.find(([, items]) => items.includes(current)) || WAYS[0];
  const fixed = current[0] === "starter" || current[0] === "env";
  const tail = current[3] ?? "";
  const asList = (text: string) => text.replace("target/my-app.jar", "/app/my-app.jar").split(" ").join("\", \"");
  const there = "Inside a container this machine is not 127.0.0.1: use the server's address as the container sees it. ";
  let note = current[2], text: string;
  if (current[0] === "starter") {
    text = "<dependency>\n  <groupId>io.github.uselupa</groupId>\n  <artifactId>lupa-spring-boot-starter</artifactId>\n  <version>0.40.1</version>\n</dependency>\n\nlupa.server=" + address + "\nlupa.key=" + key;
  } else if (current[0] === "env") {
    text = "LUPA_SERVER=" + address + "\nLUPA_APP=my-app\nLUPA_AGENT_KEY=" + key + "\n\n./lupa-agent/lupa run -- java -jar my-app.jar";
  } else if (place === "docker") {
    note += " Copy the lupa-agent folder into the image and start the program through it. " + there;
    text = "COPY lupa-agent /lupa\nENV LUPA_SERVER=" + address + " LUPA_APP=my-app LUPA_AGENT_KEY=" + key + "\nENTRYPOINT [\"/lupa/lupa\", \"run\", \"--\", \"" + asList(tail) + "\"]";
  } else if (place === "compose") {
    note += " Mount the folder instead of changing the image. " + there;
    text = "services:\n  my-app:\n    volumes:\n      - ./lupa-agent:/lupa:ro\n    environment:\n      LUPA_SERVER: " + address + "\n      LUPA_APP: my-app\n      LUPA_AGENT_KEY: " + key + "\n    command: [\"/lupa/lupa\", \"run\", \"--\", \"" + asList(tail) + "\"]";
  } else if (place === "k8s") {
    note += " Put the lupa-agent folder in the image as for Docker, then set these on the container. Use the server's service address, not 127.0.0.1.";
    text = "env:\n  - { name: LUPA_SERVER, value: \"" + address + "\" }\n  - { name: LUPA_APP, value: my-app }\n  - { name: LUPA_AGENT_KEY, value: \"" + key + "\" }\ncommand: [\"/lupa/lupa\", \"run\", \"--\", \"" + asList(tail) + "\"]";
  } else {
    note += " Unpack lupa-agent.zip next to the program (download link below).";
    text = "./lupa-agent/lupa run --server " + address + " --app my-app --key " + key + " -- " + tail;
  }

  return (
    <div className="home joining">
      {hero}
      {machines.map((machine, mi) => {
        const all = machine.processes.map((p) => ({ ...p, host: machine.id || "", machine: machine.name || "" }));
        const java = all.filter((p) => p.language === "java" || p.joinable || (p.language === "python" && !p.worker && (p.connected || instanceOf(p))));
        const python = all.filter((p) => p.language === "python" && !java.includes(p) && !p.worker);
        return (
          <section className="panelbox" key={(machine.id ?? "") + "|" + mi}>
            <PTitle text={machine.title} />
            {!machine.ok && <div className="empty">{machine.why}</div>}
            {machine.ok && java.length === 0 && (
              <div className="empty">{"No program that can be connected is running here" + (machine.user ? " as user " + machine.user : " under the same user as the server") + ". Start yours and it appears in this list within a few seconds."}</div>
            )}
            {java.map((p) => {
              const id = idOf(p);
              const joined = instanceOf(p);
              return (
                <div key={id}>
                  <div className="found">
                    <div className="what">
                      <b>{p.name}</b>
                      <small className="mono muted">{(p.language === "python" ? "Python " + (p.version || "") + " · " + (p.detail || "") : (p.detail || "Java")) + (p.at ? " · in container " + p.at : "") + " · process " + p.pid + began(p.started)}</small>
                    </div>
                    {(p.connected || joined) ? (
                      <>
                        <span className="badge">{joined ? "connected as " + joined.app : "connected"}</span>
                        {joined && <button type="button" className="small" onClick={() => leave(joined.agent, p.name)}>Disconnect</button>}
                      </>
                    ) : joining && joining.id === id && !joining.failed ? (
                      <span className="muted">{joining.note}</span>
                    ) : (
                      <>
                        <label className="as">as
                          <input type="text" spellCheck={false} aria-label={"Name for " + p.name + " in Lupa"}
                            value={NAMES[id] !== undefined ? NAMES[id] : p.app}
                            onChange={(e) => { NAMES[id] = e.target.value; redraw((n) => n + 1); }}
                            onKeyDown={(e) => { if (e.key === "Enter") join(p); }} />
                        </label>
                        <button type="button" className="primary" onClick={() => join(p)}>Connect</button>
                      </>
                    )}
                  </div>
                  {joining && joining.id === id && joining.failed && <div className="problem">{joining.note}</div>}
                </div>
              );
            })}
            {python.map((p) => (
              <div className="found" key={idOf(p)}>
                <div className="what">
                  <b>{p.name}</b>
                  <small className="mono muted">{"Python" + (p.version ? " " + p.version : "") + (p.at ? " · in container " + p.at : "") + " · process " + p.pid + began(p.started)}</small>
                </div>
                <span className="muted">A running program can be joined from Python 3.14. Start this one once through lupa run, see below.</span>
              </div>
            ))}
          </section>
        );
      })}

      <section className="panelbox">
        <PTitle text={(found.hosts || []).length === 0 ? "See the programs on another machine" : "Add another machine"} />
        <p className="fine">Run the Lupa agent once on the machine where your programs run, as the same user. It finds them and they appear here; you pick one and press Connect. Nothing is restarted and no start command changes. It needs a JDK.</p>
        <CopyBox text={"./lupa-agent/lupa agent --server " + address + " --key " + key} />
      </section>

      <section className="panelbox">
        <PTitle text="Or start a program connected" />
        <div className="wayrow">
          <Field label="Language"><Pick options={WAYS.map(([name], i) => [String(i), name])} value={String(WAYS.indexOf(group))} onChange={(i) => setWay(WAYS[Number(i)][1][0][0])} /></Field>
          <Field label="Framework or tool"><Pick options={group[1].map(([id, label]) => [id, label])} value={current[0]} onChange={setWay} /></Field>
          {!fixed && <Field label="Where it runs"><Pick options={PLACES} value={place} onChange={setPlace} /></Field>}
        </div>
        <p className="fine">{note}</p>
        {!fixed && (
          <p className="fine">Get the agent: <a href="https://github.com/uselupa/lupa/releases/latest/download/lupa-agent.zip" target="_blank" rel="noopener noreferrer">download lupa-agent.zip</a></p>
        )}
        <CopyBox text={text} />
      </section>
      {apps.length > 0 && <button type="button" className="small" onClick={() => go({ name: "home" })}>Back</button>}
    </div>
  );
}
