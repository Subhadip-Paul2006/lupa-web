import { Fragment, useEffect, useRef } from "react";
import type { Run } from "@lupa/core";
import { asContainer, asObject, compactValue } from "@lupa/core";
import { VarTable } from "./ValueGrid";
import { kind, shortClass, title } from "@lupa/core";
import type { Selection } from "@lupa/core";
import type { Probe } from "./lupa";

const JAVA = new Set("abstract boolean break byte case catch char class const continue default do double else enum extends final finally float for if implements import instanceof int interface long native new null package private protected public record return short static super switch synchronized this throw throws transient try var void volatile while true false".split(" "));
const PY = new Set("False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield match case self".split(" "));

export function Highlight({ text, python }: { text: string; python: boolean }) {
  const pattern = python
    ? /(#.*$)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|\b(\d+(?:\.\d+)?)\b|\b([A-Za-z_]\w*)\b/g
    : /(\/\/.*$|\/\*.*?\*\/|^\s*\*.*$)|("(?:[^"\\]|\\.)*")|\b(\d+(?:\.\d+)?[dDfFlL]?)\b|\b([A-Za-z_]\w*)\b/g;
  const words = python ? PY : JAVA;
  const parts: React.ReactNode[] = [];
  let at = 0, match: RegExpExecArray | null, key = 0;
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > at) parts.push(text.slice(at, match.index));
    at = match.index + match[0].length;
    const style = match[1] ? "com" : match[2] ? "str" : match[3] ? "lit" : words.has(match[4]) ? "kw" : null;
    parts.push(style ? <i key={key++} className={style}>{match[0]}</i> : match[0]);
  }
  if (at < text.length) parts.push(text.slice(at));
  return <span className="src">{parts}</span>;
}

export interface CodeLine { n: number; text: string; skeleton?: boolean; range?: string }

const LAMBDA_LINE = /(\([^()]*\)|\b[A-Za-z_]\w*)\s*->/;

/** A value is set where a statement ends, which can be several lines below where it starts. Show it on the first line, where the name is written. */
function statementStart(textOf: Map<number, string>, at: number, name: string): number {
  const ends = (line: string) => { const t = line.trim(); return t === "" || /[;{}]\s*(\/\/.*)?$/.test(t) || /^(\/\/|\/\*|\*|@)/.test(t); };
  let start = at;
  for (let step = 0; step < 12; step++) {
    const above = textOf.get(start - 1);
    if (above === undefined || ends(above)) break;
    start--;
  }
  const written = new RegExp("(^|[^\\w$.])" + name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s*=[^=]");
  return start < at && written.test(textOf.get(start) || "") ? start : at;
}

export function name(n: number, classes: { sel: boolean; watched: string | null; thrown: boolean; ran: boolean }): string {
  const parts = classes.watched ? ["Lines " + classes.watched + ", watched"] : ["Line " + n];
  if (classes.sel) parts.push("selected");
  if (classes.thrown) parts.push("error in this run");
  else if (classes.ran) parts.push("ran in this run");
  return parts.join(", ") + ". ";
}

interface Props {
  lines: CodeLine[];
  className: string;
  python: boolean;
  watches: Probe[];
  run: Run | null;
  sel: Selection | null;
  kb: number;
  dragging: boolean;
  empty: string;
  onPress(n: number, shift: boolean): void;
  onEnter(n: number): void;
  onKey(event: React.KeyboardEvent<HTMLDivElement>): void;
  onOpenWatch(probe: Probe): void;
  openChips: Set<string>;
  onToggleChip(key: string): void;
  control: React.ReactNode;
}

export function CodeBox(p: Props) {
  const kbRow = useRef<HTMLDivElement | null>(null);
  useEffect(() => { kbRow.current?.scrollIntoView?.({ block: "nearest" }); }, [p.kb]);
  if (p.lines.length === 0) return <div className="codebox" tabIndex={0}><div className="empty">{p.empty}</div></div>;

  const run = p.run;
  const simple = shortClass(p.className).split("$")[0];
  const errFrames = run && run.kind === "err" ? run.frames.filter((f) => f.where.split(".")[0] === simple) : [];
  const first = run && run.kind === "blk" ? run.path![0] : 0;
  const last = run && run.kind === "blk" ? run.path![run.path!.length - 1] : 0;
  const textOf = new Map(p.lines.map((l) => [l.n, l.text]));
  const moved = new Map<number, { name: string; value: string; was: string | null }[]>();
  if (run && run.kind === "blk") {
    for (const [at, list] of run.changes!) for (const change of list) {
      const target = statementStart(textOf, at, change.name);
      if (!moved.has(target)) moved.set(target, []);
      moved.get(target)!.push(change);
    }
  }

  return (
    <div className="codebox" tabIndex={0} role="group" onKeyDown={p.onKey}
      aria-label="Source code. Up and Down move between lines, Space selects the line, Shift with Up or Down takes a block, Enter starts the watch.">
      {p.lines.map((line) => {
        const n = line.n;
        const block = p.watches.find((c) => c.endLine > c.line && n >= c.line && n <= c.endLine);
        const inSel = Boolean(p.sel && n >= p.sel.from && n <= p.sel.to);
        const ran = Boolean(run && run.kind === "blk" && run.path!.includes(n));
        const frame = errFrames.find((f) => f.line === n);
        const thrown = Boolean(frame && run && run.frames[0] === frame);
        const hot = Boolean((run && run.kind === "blk" && run.focal && run.focal.line === n) || thrown);
        const ranHere = ran || Boolean(frame && !thrown) || Boolean(run && run.kind === "mth" && run.frames[0].line === n);
        const classes = ["crow"];
        if (line.skeleton) classes.push("skel");
        if (block) classes.push("watched");
        if (ranHere) classes.push("ran");
        if (hot) classes.push("hot");
        if (thrown) classes.push("thrown");
        if (inSel) classes.push("sel");
        if (p.kb === n) classes.push("kb");
        const starting = run ? [] : p.watches.filter((c) => c.line === n);
        const changes = (moved.get(n) ?? []).filter((c) => !(hot && run && run.focal && c.name === run.focal.name));
        const expandedHere = changes.filter((c) => p.openChips.has(n + "/" + c.name) && (asObject(c.value) || asContainer(c.value))).map((c) => [c.name, c.value] as [string, string]);
        const branches: { yes: boolean; text: string }[] = [];
        if (run && run.kind === "blk" && ran) {
          if (/^\s*(\}\s*else\s+)?if\b.*\{\s*$/.test(line.text)) {
            let next = n + 1;
            while (next <= last && /^\s*(\/\/.*)?$/.test(textOf.get(next) || "")) next++;
            if (next <= last) { const went = run.path!.includes(next); branches.push({ yes: went, text: went ? "went in" : "skipped" }); }
          }
          if (LAMBDA_LINE.test(line.text) && !/^\s*(case|default)\b/.test(line.text)) {
            const at = run.frames.findIndex((f) => f.line === n);
            const after = run.frames[at + 1];
            const called = at >= 0 && (run.frames[at].lambdaCalled || (after && after.lambda));
            branches.push({ yes: Boolean(called), text: called ? "lambda called" : "lambda not called" });
          }
        }
        const chipText = changes.reduce((sum, c) => sum + c.name.length + 3 + compactValue(c.value).length, 0) + branches.reduce((sum, b) => sum + b.text.length, 0);
        const below = (changes.length > 0 || branches.length > 0) && line.text.length + chipText > 70;
        const chipRow = (changes.length > 0 || branches.length > 0) && (
          <span className={"chips" + (below ? " below" : "")}>
            {branches.map((b) => <span key={b.text} className={"branch " + (b.yes ? "yes" : "no")}>{b.text}</span>)}
            {changes.map((c) => {
              const key = n + "/" + c.name;
              const expandable = Boolean(asObject(c.value) || asContainer(c.value));
              return (
                <Fragment key={c.name}>
                  <span className={"chip" + (expandable ? " expandable" : "") + (expandable && p.openChips.has(key) ? " openchip" : "")} title={expandable ? "Click to see every field" : c.name + " = " + c.value}
                    role={expandable ? "button" : undefined} tabIndex={expandable ? 0 : undefined}
                    onMouseDown={expandable ? (e) => e.stopPropagation() : undefined}
                    onClick={expandable ? (e) => { e.stopPropagation(); p.onToggleChip(key); } : undefined}
                    onKeyDown={expandable ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); p.onToggleChip(key); } } : undefined}>
                    <i>{c.name} = </i>{compactValue(c.value)}
                  </span>
                  {c.was !== null && <span className="was">was {c.was}</span>}
                </Fragment>
              );
            })}
          </span>
        );
        const underPath = Boolean(run && run.kind === "blk" && n < last);
        const pathGut = <span className="gut">{underPath && <span className="path" />}</span>;
        return (
          <Fragment key={n}>
            <div className={classes.join(" ")} data-n={n} data-block={block ? block.line + " to " + block.endLine : undefined}
              ref={p.kb === n ? kbRow : undefined}
              title="Click to watch this line; drag or shift-click to watch a block"
              onMouseDown={(e) => { if (e.button !== 0 || (e.target as HTMLElement).closest("button")) return; e.preventDefault(); p.onPress(n, e.shiftKey); }}
              onMouseEnter={() => p.onEnter(n)}>
              <span className="sr">{name(n, { sel: inSel, watched: block ? block.line + " to " + block.endLine : null, thrown, ran: ranHere })}</span>
              <span className="gut" title={ranHere ? undefined : "Select this line to watch it"}>
                {run && run.kind === "blk" && n >= first && n <= last && <span className={"path" + (n === first ? " start" : n === last ? " end" : "")} />}
                {ranHere && <span className={"pdot" + (hot ? " big" : "")} />}
                {starting.length === 1 && (
                  <button type="button" className={"ring " + kind(starting[0])} title={starting[0].createdBy ? "by " + starting[0].createdBy : undefined}
                    aria-label={"Open " + title(starting[0])} onClick={() => p.onOpenWatch(starting[0])} />
                )}
                {starting.length > 1 && <span className="count" title={starting.length + " watches start here"}>{starting.length}</span>}
              </span>
              <span className="num">{n}</span>
              <Highlight text={line.text} python={p.python} />
              {!below && chipRow}
              {line.range && <span className="chips"><span className="was">{line.range}</span></span>}
            </div>
            {below && <div className="under">{pathGut}<div className="body">{chipRow}</div></div>}
            {run && run.kind === "blk" && n === first && run.frames[0].vals.size > 0 && [...run.frames[0].vals].some(([k]) => k !== "this") && (
              <div className="under">{pathGut}<div className="body"><div className="vals"><span className="lbl">Coming in, before this block ran</span><VarTable vals={run.frames[0].vals} /></div></div></div>
            )}
            {expandedHere.length > 0 && (
              <div className="under">{pathGut}<div className="body"><div className="vals">{run && <span className="lbl">Values before line {n} ran.</span>}<VarTable vals={expandedHere} /></div></div></div>
            )}
            {run && run.kind === "blk" && run.focal && run.focal.line === n && (() => {
              const steps = run.focal.steps, lastStep = steps[steps.length - 1], before = steps[steps.length - 2], times = steps.length - 1;
              return (
                <div className="under hot">{pathGut}<div className="body"><div className="focal">
                  <span className="name">{run.focal.name}</span>
                  <span className="nums"><s>{before.value}</s><span>{lastStep.value}</span></span>
                  <span className="why">Changed {times === 2 ? "twice" : times + " times"} in this run: {steps.slice(1, -1).map((st) => st.value + " at line " + st.line).join(", ")}, then {lastStep.value} here.</span>
                </div></div></div>
              );
            })()}
            {frame && run && run.kind === "err" && (
              <div className="under"><span className="gut" /><div className="body"><div className={"vals" + (thrown ? " err" : "")}>
                {thrown ? <span className="msg">{run.what}</span> : <span className="lbl">The error passed through here, in {frame.where.split(":")[0]}</span>}
                <VarTable vals={frame.vals} tone={thrown ? "err" : ""} /></div></div></div>
            )}
            {run && run.kind === "mth" && run.frames[0].line === n && (
              <div className="under"><span className="gut" /><div className="body"><div className="inlinevals">
                {[...run.frames[0].vals].filter(([k]) => k !== "this").slice(0, 5).map(([k, v]) => <span className="iv" key={k}>{k} = {v.length > 40 ? v.slice(0, 40) + "…" : v}</span>)}
              </div></div></div>
            )}
            {p.sel && n === p.sel.to && !p.dragging && <div className="under"><span className="gut" /><div className="body">{p.control}</div></div>}
          </Fragment>
        );
      })}
    </div>
  );
}
