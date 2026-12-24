import { describe, expect, it } from "vitest";
import { buildRuns, linesWithin } from "../src";
import type { Probe, RawEvent, Run } from "../src";

const block: Probe = { id: "p1", app: "shop", class: "shop.Orders", kind: "line", line: 4, endLine: 8, hits: 15, status: "ACTIVE", expiresAt: "2026-12-24T10:00:00Z", agents: [{ status: "ACTIVE" }] };
const at = (ms: number): string => new Date(Date.UTC(2026, 11, 24, 9, 0, 0, ms)).toISOString();
const event = (run: number | undefined, line: number, text: string, ms = 0, lambda = false, agent = "a1"): RawEvent =>
  ({ time: at(ms), agent, host: "vm", location: "Orders" + (lambda ? ".lambda:" : ":") + line, text, ...(run ? { run } : {}) });
const lines = (runs: Run[]): number[][] => runs.map((run) => run.path!);

describe("runs the agent has numbered", () => {
  it("keeps three calls at once apart, each with its own values", () => {
    const mixed = [4, 5, 6, 7, 8].flatMap((line) => [1, 2, 3].map((order) => event(order, line, "order=" + order + (line > 4 ? "  price=" + order * 10 : ""), line)));
    const runs = buildRuns(block, mixed);
    expect(lines(runs)).toEqual([[4, 5, 6, 7, 8], [4, 5, 6, 7, 8], [4, 5, 6, 7, 8]]);
    expect(runs.map((run) => run.frames.map((frame) => frame.vals.get("order")).join(""))).toEqual(["11111", "22222", "33333"]);
    expect(runs.map((run) => run.changes!.get(4))).toEqual([1, 2, 3].map((order) => [{ name: "price", value: String(order * 10), was: null }]));
    expect(new Set(runs.map((run) => run.id)).size).toBe(3);
  });

  it("keeps the same number of two agents apart", () => {
    expect(buildRuns(block, [event(1, 4, "a=1"), event(1, 4, "a=2", 0, false, "a2")])).toHaveLength(2);
  });

  it("does not end a run that waits for a long time, or passes its first line again", () => {
    expect(lines(buildRuns(block, [event(1, 4, ""), event(1, 5, "", 60_000), event(1, 4, "", 60_001)]))).toEqual([[4, 5, 4]]);
  });

  it("counts a lambda on the first line as part of its call", () => {
    const runs = buildRuns(block, [event(1, 4, "order=1"), event(1, 4, "one=1", 0, true), event(1, 4, "one=2", 0, true), event(1, 5, "order=1")]);
    expect(lines(runs)).toEqual([[4, 5]]);
    expect(runs[0].frames[0].lambdaCalled).toBe(true);
  });

  it("marks the line that handed a lambda to another thread, one line for each lambda", () => {
    const runs = buildRuns(block, [event(1, 4, ""), event(2, 4, ""), event(3, 4, "x=1", 1, true), event(4, 4, "x=2", 1, true)]);
    expect(runs).toHaveLength(2);
    expect(runs.every((run) => run.frames[0].lambdaCalled && run.frames.length === 1)).toBe(true);
  });

  it("shows the lines of a longer lambda on another thread as a run of its own", () => {
    expect(lines(buildRuns(block, [event(1, 4, ""), event(2, 5, "x=1", 1, true), event(1, 7, "", 2), event(2, 6, "x=1", 3, true)]))).toEqual([[4, 7], [5, 6]]);
  });

  it("keeps two errors at the same moment apart", () => {
    const error = { ...block, kind: "exception", line: 0, endLine: 0 };
    const mixed = [event(1, 9, "java.lang.Error | a=1"), event(2, 9, "java.lang.Error | a=2"), event(1, 20, "java.lang.Error | b=1"), event(2, 20, "java.lang.Error | b=2")];
    expect(buildRuns(error, mixed).map((run) => run.frames.map((frame) => [...frame.vals].join()))).toEqual([["a,1", "b,1"], ["a,2", "b,2"]]);
  });

  it("puts captures without a number together by time, also next to numbered ones", () => {
    const runs = buildRuns(block, [event(undefined, 4, ""), event(7, 4, "", 1), event(undefined, 5, "", 2), event(7, 5, "", 3)]);
    expect(lines(runs)).toEqual([[4, 5], [4, 5]]);
  });
});

describe("the lines a run could have passed", () => {
  it("leaves out the lines of another method in the same block", () => {
    const runs = buildRuns(block, [event(1, 4, ""), event(1, 6, ""), event(2, 4, ""), event(2, 5, ""), event(3, 8, "")]);
    expect(linesWithin(runs, runs[0])).toEqual([4, 5, 6]);
    expect(linesWithin(runs, runs[2])).toEqual([8]);
  });
});
