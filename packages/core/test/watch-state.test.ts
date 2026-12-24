import { describe, expect, it } from "vitest";
import { state, watchToShow } from "../src";
import type { Probe } from "../src";

const probe = (over: Partial<Probe>): Probe => ({ id: "p1", app: "shop", class: "x.Y", kind: "line", line: 6, endLine: 0, hits: 5, status: "ACTIVE", expiresAt: "", createdBy: "ayla", agents: [{ status: "ACTIVE" }], ...over });

describe("a class opened without a watch", () => {
  const show = (list: Probe[], gone?: (id: string) => boolean) => watchToShow(list, "shop", "x.Y", "ayla", gone);
  it("shows the newest watch that captured something", () => {
    expect(show([probe({ id: "p1" }), probe({ id: "p2" }), probe({ id: "p3", hits: 0 })])).toBe("p2");
  });
  it("takes a running one before a finished one, and yours before others'", () => {
    expect(show([probe({ id: "p1" }), probe({ id: "p2", status: "EXPIRED" })])).toBe("p1");
    expect(show([probe({ id: "p1" }), probe({ id: "p2", createdBy: "murad" })])).toBe("p1");
    expect(show([probe({ id: "p1", status: "EXPIRED" }), probe({ id: "p2", createdBy: "murad" })])).toBe("p2");
  });
  it("shows nothing when there is nothing to show", () => {
    expect(show([])).toBeNull();
    expect(show([probe({ hits: 0 }), probe({ app: "other" }), probe({ class: "x.Z" })])).toBeNull();
    expect(show([probe({ id: "p1" }), probe({ id: "p2" })], (id) => id === "p2")).toBe("p1");
  });
});

describe("the words for a watch", () => {
  it("says that no copy of the application is connected", () => {
    expect(state(probe({ status: "WAITING_FOR_AGENTS" })).word).toBe("Not connected");
    expect(state(probe({ status: "WAITING_FOR_AGENTS", hits: 0, agents: [] })).word).toBe("Waiting");
  });
  it("says that the method is already running, until something is captured", () => {
    const note = "line 11 has no code; watching line 12; the method run is running now; the watch starts at its next call";
    const said = state(probe({ hits: 0, agents: [{ status: "ACTIVE", note }] }));
    expect(said.key).toBe("waiting");
    expect(said.text).toMatch(/^The method run is running now/);
    expect(state(probe({ hits: 1, agents: [{ status: "ACTIVE", note: "" }] })).key).toBe("capturing");
  });
});
