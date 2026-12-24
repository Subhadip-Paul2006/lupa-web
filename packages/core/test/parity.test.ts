import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { buildRuns, parseValues, state, title, counted, kind, fromHash, toHash } from "../src";
import type { Probe, RawEvent } from "../src";

const legacySource = fs.readFileSync(path.resolve(__dirname, "../../../src/app.js"), "utf8");

function grab(name: string): string {
  const start = legacySource.indexOf("function " + name + "(");
  if (start < 0) throw new Error("not found: " + name);
  let depth = 0, i = legacySource.indexOf("{", start);
  const begin = i;
  for (; i < legacySource.length; i++) {
    if (legacySource[i] === "{") depth++;
    if (legacySource[i] === "}" && --depth === 0) break;
  }
  void begin;
  return legacySource.slice(start, i + 1);
}

const sandbox: any = { Date, Math, Map, JSON, String, parseInt };
const code = [
  "const LAMBDA_LINE = /x/;",
  "const lineOf = (where) => parseInt(String(where).split(':').pop(), 10) || 0;",
  "const shortClass = (name) => String(name).split('.').pop();",
  "const plural = (count, word) => count.toLocaleString() + ' ' + word + (count === 1 ? '' : 's');",
  ...["values", "study", "buildRuns", "kind", "title", "state", "counted"].map(grab),
  "this.legacy = { values, buildRuns, kind, title, state, counted };"
].join("\n");
vm.createContext(sandbox);
vm.runInContext(code, sandbox);
const legacy = sandbox.legacy;

const plain = (value: unknown): unknown => JSON.parse(JSON.stringify(value, (_k, v) => (v instanceof Map ? { __map: [...v] } : v)));

const block: Probe = { id: "p1", app: "demo", class: "demo.Hard", kind: "line", line: 40, endLine: 46, hits: 3, status: "ACTIVE", expiresAt: "2026-12-13T10:00:00Z", agents: [{ status: "ACTIVE" }] };
const line: Probe = { ...block, id: "p2", endLine: 40 };
const exc: Probe = { ...block, id: "p3", kind: "exception", line: 0, endLine: 0 };

const blockEvents: RawEvent[] = [
  { time: "2026-12-13T04:14:37.000Z", agent: "a1", host: "vm", location: "demo.Hard:40", text: "x=1  total=0  this=Hard@1" },
  { time: "2026-12-13T04:14:37.010Z", agent: "a1", host: "vm", location: "demo.Hard:41", text: "x=1  total=1  this=Hard@1" },
  { time: "2026-12-13T04:14:37.020Z", agent: "a1", host: "vm", location: "demo.Hard:42", text: "x=1  total=3  this=Hard@1" },
  { time: "2026-12-13T04:14:37.030Z", agent: "a1", host: "vm", location: "demo.Hard:43", text: "x=1  total=7  this=Hard@1" },
  { time: "2026-12-13T04:20:00.000Z", agent: "a1", host: "vm", location: "demo.Hard:40", text: "x=2  total=0  this=Hard@1" }
];
const errEvents: RawEvent[] = [
  { time: "2026-12-13T04:14:37.000Z", agent: "a1", host: "vm", location: "demo.Hard.tryCatch:46", text: "ArithmeticException | x=0" },
  { time: "2026-12-13T04:14:37.100Z", agent: "a1", host: "vm", location: "demo.Hard.main:12", text: "ArithmeticException | n=1" }
];

describe("parity with the shipped web code", () => {
  it("parses values", () => {
    const text = "name=Ada Lovelace  age=36  tags=[a, b]";
    expect(plain(parseValues(text))).toEqual(plain(legacy.values(text)));
  });
  it("builds block runs", () => {
    expect(plain(buildRuns(block, blockEvents))).toEqual(plain(legacy.buildRuns(block, blockEvents)));
  });
  it("builds line runs", () => {
    expect(plain(buildRuns(line, blockEvents))).toEqual(plain(legacy.buildRuns(line, blockEvents)));
  });
  it("builds error runs with their places", () => {
    const mine = buildRuns(exc, errEvents);
    expect(mine).toHaveLength(1);
    expect(mine[0].frames).toHaveLength(2);
    expect(plain(mine)).toEqual(plain(legacy.buildRuns(exc, errEvents)));
  });
  it("names and kinds agree", () => {
    for (const probe of [block, line, exc]) {
      expect(kind(probe)).toBe(legacy.kind(probe));
      expect(title(probe)).toBe(legacy.title(probe));
      expect(title(probe, true)).toBe(legacy.title(probe, true));
      expect(state(probe)).toEqual(legacy.state(probe));
      expect(counted(probe)).toBe(legacy.counted(probe));
    }
  });
  it("routes round-trip", () => {
    for (const hash of ["#/", "#/all", "#/requests", "#/connect", "#/settings", "#/class/demo.Hard", "#/class/demo.Hard/p1", "#/class/demo.Hard?app=orders", "#/class/demo.Hard/p1?app=orders"]) {
      expect(toHash(fromHash(hash))).toBe(hash);
    }
  });
  it("an address names its application, and a broken one is still read", () => {
    expect(fromHash("#/class/demo.Hard/p1?app=orders")).toEqual({ name: "class", className: "demo.Hard", watchId: "p1", app: "orders" });
    expect(fromHash("#/class/demo.Hard")).toEqual({ name: "class", className: "demo.Hard", watchId: null });
    expect(fromHash("#/class/demo.Hard%?app=%")).toEqual({ name: "class", className: "demo.Hard%", watchId: null, app: "%" });
  });
  it("a watch whose code changed is finished and says why", () => {
    const changed = state({ ...block, status: "EXPIRED", ended: "changed" });
    expect(changed.done).toBe(true);
    expect(changed.text).toContain("other code on these lines");
  });
});
