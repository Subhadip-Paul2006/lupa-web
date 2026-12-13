import { useState, type FormEvent } from "react";
import { api } from "./lupa";

export interface Rules { names: string[]; bodyNames: string[]; showOnly?: unknown; shapes: Record<string, boolean>; defaults: { names: string[]; bodyNames: string[]; shapes: Record<string, boolean> } }
const merged = (rules: { names: string[]; bodyNames: string[] }) => Array.from(new Set(rules.names.concat(rules.bodyNames)));

function ListEditor({ title, admin, items, onChange, hint }: { title: string; admin: boolean; items: string[]; onChange(next: string[]): void; hint: string }) {
  const [text, setText] = useState("");
  return (
    <div className="listed">
      <h4>{title}</h4>
      <p className="hint"></p>
      <div className="chips">
        {items.map((name) => (
          <span className="chip" key={name}>{name}
            {admin && <button type="button" className="chipx" aria-label={"Remove " + name} onClick={() => onChange(items.filter((item) => item !== name))}>×</button>}
          </span>
        ))}
        {items.length === 0 && <span className="muted">Nothing in this list.</span>}
      </div>
      {admin && (
        <form className="addrow" onSubmit={(event: FormEvent) => {
          event.preventDefault();
          const added = text.split(",").map((part) => part.trim()).filter((part) => part && !items.some((item) => item.toLowerCase() === part.toLowerCase()));
          if (added.length) onChange(items.concat(added));
          setText("");
          (event.currentTarget.querySelector("input") as HTMLInputElement | null)?.focus();
        }}>
          <input placeholder={hint} aria-label={title} autoComplete="off" value={text} onChange={(e) => setText(e.target.value)} />
          <button type="submit" className="small">Add</button>
        </form>
      )}
    </div>
  );
}

export function SettingsMasking({ admin, rules, failure, onRules }: { admin: boolean; rules: Rules | null; failure: string; onRules(rules: Rules): void }) {
  const [draft, setDraft] = useState<string[] | null>(null);
  const [dirty, setDirty] = useState(false);
  const [note, setNote] = useState("");
  const [bad, setBad] = useState(false);
  const [saving, setSaving] = useState(false);
  return (
    <section className="setpart">
      <h2>What is hidden</h2>
      <p className="hint">A value whose name contains one of these shows as *** everywhere: variables, fields, headers and request bodies, for every connected application. Only the names in this list are hidden; a value under any other name is shown, whatever it looks like. Short names (under 5 letters) must match a whole word: "pin" hides user_pin, not shipping.</p>
      {!rules ? <div className="empty">{failure || "Loading…"}</div> : (
        <>
          <div className="setgrid one">
            <ListEditor title="Hidden names" admin={admin} items={draft ?? merged(rules)} hint="password, salary, passport number"
              onChange={(next) => { setDraft(next); setDirty(true); setNote("Not saved yet."); setBad(false); }} />
          </div>
          {admin && (
            <>
              <div className="saverow">
                <button type="button" className="primary" id="mask-save" disabled={!dirty || saving} onClick={async () => {
                  setSaving(true);
                  try {
                    const names = draft ?? merged(rules);
                    const saved = await api.send<Rules>("/settings/masking", "POST", { names, bodyNames: names, showOnly: rules.showOnly, shapes: rules.shapes });
                    onRules(saved); setDraft(null); setDirty(false); setBad(false);
                    setNote("Saved. Connected applications pick it up within a few seconds.");
                  } catch (failureNow) { setBad(true); setNote((failureNow as Error).message); setDirty(true); }
                  setSaving(false);
                }}>Save</button>
                <button type="button" className="small" onClick={() => { setDraft(merged(rules.defaults)); setDirty(true); setNote("Not saved yet."); setBad(false); }}>Show everything</button>
                <span className={"muted" + (bad ? " bad" : "")} id="mask-note">{note}</span>
              </div>
              <p className="hint">Nothing is hidden except the names in this list. Removing a name shows its values. An agent that has not reached this server yet hides sensitive-looking names until it does.</p>
            </>
          )}
        </>
      )}
    </section>
  );
}
