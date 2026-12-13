export interface ParsedObject { type: string; fields: [string, string][]; more: string | boolean }
export interface ParsedContainer { type: string; size: number; map: boolean; items: [string, string][]; more: string | boolean }

/** Splits "a=1, b=\"x, y\", c=Other{d=2, e=3}" at the commas that are not inside quotes or brackets. */
export function splitTop(text: string): string[] {
  const parts: string[] = [];
  let depth = 0, quote = false, start = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) { if (c === "\\") i++; else if (c === '"') quote = false; continue; }
    if (c === '"') quote = true;
    else if (c === "{" || c === "[" || c === "(") depth++;
    else if (c === "}" || c === "]" || c === ")") depth--;
    else if (c === "," && depth === 0 && text[i + 1] === " ") { parts.push(text.slice(start, i)); start = i + 2; }
  }
  parts.push(text.slice(start));
  return parts;
}

const cutMark = /^(\.\.\.|…)/;

/** "Type{a=1, b=\"x\"}" as a type and its fields, so an object reads as a list. The closing brace may be missing: a long value is cut. */
export function asObject(value: unknown): ParsedObject | null {
  const text = String(value).trim();
  const match = /^([\w$.]+)\{([\s\S]*?)\}?$/.exec(text);
  if (!match) return null;
  const fields: [string, string][] = [];
  let more: string | boolean = false;
  const parts = splitTop(match[2]);
  if (!/\}$/.test(text)) { parts.pop(); more = true; }
  for (const part of parts) {
    if (cutMark.test(part.trim())) { more = part.trim().replace(cutMark, "").replace(/^\s*/, "") || true; continue; }
    const cut = part.indexOf("=");
    if (cut > 0 && /^[\w$.]+$/.test(part.slice(0, cut))) fields.push([part.slice(0, cut), part.slice(cut + 1)]);
    else return null;
  }
  return fields.length ? { type: match[1], fields, more } : null;
}

/** A list, set, map or array as the agent writes it: "ArrayList(size=3)[a, b]", "HashMap(size=2){k=v}", "int[4]{1, 2}". */
export function asContainer(value: unknown): ParsedContainer | null {
  const text = String(value).trim();
  let match = /^([\w$.]+)\(size=(\d+)\)([[{])([\s\S]*)$/.exec(text);
  let type: string, size: number, map: boolean, body: string;
  if (match) { type = match[1]; size = Number(match[2]); map = match[3] === "{"; body = match[4]; }
  else {
    const arr = /^([\w$.]+)\[(\d+)\]\{([\s\S]*)$/.exec(text);
    if (!arr) return null;
    type = arr[1] + "[]"; size = Number(arr[2]); map = false; body = arr[3];
  }
  const closed = body.endsWith(map ? "}" : "]") || (!/\(size=/.test(text) && body.endsWith("}"));
  if (closed) body = body.slice(0, -1);
  const items: [string, string][] = [];
  let more: string | boolean = !closed;
  const parts = splitTop(body);
  if (!closed) parts.pop();
  for (const part of parts) {
    if (cutMark.test(part.trim())) { more = part.trim().replace(cutMark, "").replace(/^\s*/, "") || true; continue; }
    if (map) {
      const cut = part.indexOf("=");
      items.push(cut > 0 ? [part.slice(0, cut), part.slice(cut + 1)] : [String(items.length), part]);
    } else items.push(["[" + items.length + "]", part]);
  }
  return { type, size, map, items, more };
}

export const shortType = (type: string): string => String(type).split(".").pop() ?? "";

/** One line for a value on a code line: long text is cut, an object shows its first two fields. */
export function compactValue(value: unknown): string {
  const text = String(value);
  const object = asObject(text);
  if (!object) return text.length > 60 ? text.slice(0, 60) + "…" : text;
  const shown = object.fields.slice(0, 2).map(([key, inner]) => key + "=" + (String(inner).length > 20 ? String(inner).slice(0, 20) + "…" : inner));
  const rest = object.fields.length - shown.length + (object.more ? 1 : 0);
  return shortType(object.type) + " { " + shown.join(", ") + (rest > 0 ? ", +" + rest + " more" : "") + " }";
}
