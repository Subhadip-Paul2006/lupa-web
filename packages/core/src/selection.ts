export interface Selection { from: number; to: number; anchor: number; when?: string }

export interface CodeNav { kb: number; sel: Selection | null }

export type NavKey = "ArrowDown" | "ArrowUp" | " " | "Escape";

/** What the keys do on the code box. `numbers` are the line numbers on screen, in order. Enter is handled by the screen: it moves focus to "Only when". */
export function navigate(state: CodeNav, key: NavKey, shift: boolean, numbers: number[]): CodeNav {
  if (numbers.length === 0) return state;
  const at = Math.max(0, numbers.indexOf(state.kb));
  if (key === "ArrowDown" || key === "ArrowUp") {
    const next = numbers[Math.max(0, Math.min(numbers.length - 1, at + (key === "ArrowDown" ? 1 : -1)))];
    if (shift && state.sel) {
      const anchor = state.sel.anchor;
      return { kb: next, sel: { from: Math.min(anchor, next), to: Math.max(anchor, next), anchor, when: state.sel.when } };
    }
    return { kb: next, sel: state.sel };
  }
  if (key === " ") {
    const line = state.kb || numbers[at];
    return { kb: line, sel: { from: line, to: line, anchor: line } };
  }
  if (key === "Escape") return { kb: state.kb, sel: null };
  return state;
}

/** Pressing a line with the mouse: shift extends the block, otherwise it starts a new one. */
export function press(sel: Selection | null, n: number, shift: boolean): { sel: Selection; dragging: boolean } {
  if (shift && sel) return { sel: { from: Math.min(sel.from, n), to: Math.max(sel.to, n), anchor: sel.anchor, when: sel.when }, dragging: false };
  return { sel: { from: n, to: n, anchor: n }, dragging: true };
}

/** Dragging over a line while the button is down. */
export function drag(sel: Selection, n: number): Selection {
  return { from: Math.min(sel.anchor, n), to: Math.max(sel.anchor, n), anchor: sel.anchor, when: sel.when };
}
