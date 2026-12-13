import { describe, expect, it } from "vitest";
import { navigate, press, drag } from "../src";

const lines = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13];

describe("code keys", () => {
  it("moves with the arrows and stays inside the file", () => {
    let s = { kb: 0, sel: null as any };
    s = navigate(s, "ArrowUp", false, lines);
    expect(s.kb).toBe(1);
    for (let i = 0; i < 20; i++) s = navigate(s, "ArrowDown", false, lines);
    expect(s.kb).toBe(13);
  });
  it("selects with space and extends with shift", () => {
    let s = { kb: 0, sel: null as any };
    for (let i = 0; i < 8; i++) s = navigate(s, "ArrowDown", false, lines);
    s = navigate(s, " ", false, lines);
    expect(s.sel).toEqual({ from: 9, to: 9, anchor: 9 });
    for (let i = 0; i < 3; i++) s = navigate(s, "ArrowDown", true, lines);
    expect(s.sel).toMatchObject({ from: 9, to: 12 });
    s = navigate(s, "ArrowUp", true, lines);
    expect(s.sel).toMatchObject({ from: 9, to: 11 });
  });
  it("escape clears the selection and keeps the line", () => {
    const s = navigate({ kb: 4, sel: { from: 4, to: 6, anchor: 4 } }, "Escape", false, lines);
    expect(s).toEqual({ kb: 4, sel: null });
  });
  it("mouse press and drag make a block", () => {
    const p = press(null, 5, false);
    expect(p.dragging).toBe(true);
    expect(drag(p.sel, 2)).toMatchObject({ from: 2, to: 5, anchor: 5 });
    expect(press(p.sel, 9, true)).toMatchObject({ sel: { from: 5, to: 9 }, dragging: false });
  });
});
