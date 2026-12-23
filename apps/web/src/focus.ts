/** A line the search list asked the class view to show: the class view takes it once when it has the source. */
let wanted: { className: string; line: number } | null = null;
export const askFocus = (className: string, line: number): void => { wanted = { className, line }; };
export function takeFocus(className: string): number | null {
  if (wanted && wanted.className === className) { const line = wanted.line; wanted = null; return line; }
  return null;
}
export const peekFocus = (className: string): number | null => (wanted && wanted.className === className ? wanted.line : null);
const listeners = new Set<() => void>();
export const onFocus = (cb: () => void): (() => void) => { listeners.add(cb); return () => { listeners.delete(cb); }; };
export const askFocusNow = (className: string, line: number): void => { askFocus(className, line); listeners.forEach((cb) => cb()); };

/** Puts the keyboard focus on the heading of the page that is shown (a page that was just chosen from the Menu). It waits a moment for the page to be drawn. */
export function focusHeading(tries = 40): void {
  const heading = document.querySelector<HTMLElement>("main.view h1");
  if (heading) {
    heading.setAttribute("tabindex", "-1");
    heading.setAttribute("data-pagefocus", "");
    heading.focus();
    return;
  }
  if (tries > 0) setTimeout(() => focusHeading(tries - 1), 50);
}
