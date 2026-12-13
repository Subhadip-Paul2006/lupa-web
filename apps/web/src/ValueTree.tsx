import { useEffect, useMemo, useState } from "react";
import { asContainer, asObject, shortType } from "@lupa/core";
import { api, type Me } from "./lupa";

interface Shared { me: Me; setStatus(text: string): void }

const matchesAll = (hay: string, words: string[]) => words.every((w) => hay.includes(w));

/** Does this value, or anything inside it, contain every word? */
function contains(name: string, value: string, words: string[]): boolean {
  if (matchesAll((name + " " + value).toLowerCase(), words)) return true;
  const kids = kidsOf(value);
  return Boolean(kids && kids.items.some(([n, v]) => contains(n, v, words)));
}

function kidsOf(text: string) {
  const object = asObject(text);
  const box = object ? null : asContainer(text);
  if (object) return { items: object.fields, more: object.more, type: object.type, count: object.fields.length + (object.more ? "+" : "") + " fields" };
  if (box) return { items: box.items, more: box.more, type: box.type, count: box.map ? box.size + " entries" : box.size + " items" };
  return null;
}

function HideButton({ name, me, setStatus, onHead }: { name: string; me: Me; setStatus(text: string): void; onHead?: boolean }) {
  if (!(me.allApplications && me.write) || name === "this" || /^\d+$/.test(name)) return null;
  const hide = async () => {
    if (!window.confirm("Hide every variable or field called \"" + name + "\" for all applications? Its values show as *** in new captures. Earlier captures keep what they held. You can take the name off again in Settings.")) return;
    try {
      const rules = await api.get<{ names: string[]; bodyNames: string[]; showOnly: unknown; shapes: unknown }>("/settings/masking");
      const names = Array.from(new Set(rules.names.concat(name)));
      const body = Array.from(new Set(rules.bodyNames.concat(name)));
      await api.send("/settings/masking", "POST", { names, bodyNames: body, showOnly: rules.showOnly, shapes: rules.shapes });
      setStatus("\"" + name + "\" is hidden from now on.");
    } catch (failure) { setStatus((failure as Error).message); }
  };
  return <button type="button" className={"thide" + (onHead ? " onhead" : "")} title="Hide this name from now on" aria-label={"Hide " + name} onClick={hide}>Hide</button>;
}

function Node({ path, name, value, depth, words, opened, toggle, me, setStatus }: {
  path: string; name: string; value: string; depth: number; words: string[]; opened: Set<string>; toggle(path: string): void; me: Me; setStatus(text: string): void;
}) {
  const kids = kidsOf(value);
  if (!kids) {
    if (words.length && !matchesAll((name + " " + value).toLowerCase(), words)) return null;
    return (
      <div className="trow">
        <span className="vk">{name}</span>
        <span className={"vv" + (value === "***" ? " masked" : value === "null" ? " nul" : "")} aria-label={value === "***" ? "Hidden value" : undefined} title={value === "***" ? "Hidden: its name is on the hidden list" : undefined}>{value}</span>
        {value !== "***" && <HideButton name={name} me={me} setStatus={setStatus} />}
      </div>
    );
  }
  if (words.length && !contains(name, value, words)) return null;
  const open = words.length ? true : opened.has(path);
  return (
    <div className={"tn" + (open ? " open" : "")}>
      <button type="button" className="thead" aria-expanded={open} onClick={() => toggle(path)}>
        <span className="caret">▸</span><span className="vk">{name}</span><span className="ttype">{shortType(kids.type)}</span><small className="tcount">{kids.count}</small>
      </button>
      <div className="tbody">
        {kids.items.map(([n, v]) => <Node key={n} path={path + "/" + n} name={n} value={v} depth={depth + 1} words={words} opened={opened} toggle={toggle} me={me} setStatus={setStatus} />)}
        {kids.more && <div className="tmore">{typeof kids.more === "string" ? kids.more.replace(/^\+/, "") + " not shown" : "more not shown"}</div>}
        {kids.items.length === 0 && !kids.more && <div className="tmore">empty</div>}
      </div>
      <HideButton name={name} me={me} setStatus={setStatus} onHead />
    </div>
  );
}

/** Everything a capture holds, as a tree. A small object opens by itself the first time it is seen. */
export function ValueTree({ rootId, vals, query, me, setStatus, command }: {
  rootId: string; vals: [string, string][]; query: string; me: Me; setStatus(text: string): void; command: { n: number; open: boolean } | null;
}) {
  const [opened, setOpened] = useState<Set<string>>(() => new Set());
  const [seen] = useState<Set<string>>(() => new Set());
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const ordered = useMemo(() => vals.filter(([n]) => n !== "this").concat(vals.filter(([n]) => n === "this")), [vals]);
  const effective = useMemo(() => {
    const next = new Set(opened);
    for (const [name, value] of ordered) {
      const key = rootId + "/" + name;
      const kids = kidsOf(String(value));
      if (kids && !seen.has(key)) { seen.add(key); if (kids.items.length <= 12) next.add(key); }
    }
    return next;
  }, [opened, ordered, rootId, seen]);
  useEffect(() => {
    if (!command) return;
    const next = new Set<string>();
    const walk = (path: string, value: string) => {
      const kids = kidsOf(value);
      if (!kids) return;
      if (command.open) next.add(path);
      for (const [n, v] of kids.items) walk(path + "/" + n, v);
    };
    for (const [name, value] of ordered) walk(rootId + "/" + name, String(value));
    setOpened(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [command?.n]);
  const toggle = (path: string) => setOpened(() => { const next = new Set(effective); if (next.has(path)) next.delete(path); else next.add(path); return next; });
  if (ordered.length === 0) return <div className="tree"><div className="empty">No local variables here.</div></div>;
  return (
    <div className="tree">
      {ordered.map(([name, value]) => (
        <Node key={name} path={rootId + "/" + name} name={name} value={String(value)} depth={0} words={words} opened={effective} toggle={toggle} me={me} setStatus={setStatus} />
      ))}
    </div>
  );
}
