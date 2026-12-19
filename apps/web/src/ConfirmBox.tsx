import { useEffect, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";

interface Props {
  /** The question, for example "Disconnect hjava on vm?". */
  title: string;
  /** What happens if the person says yes. */
  children: ReactNode;
  keepLabel: string;
  confirmLabel: string;
  onKeep(): void;
  onConfirm(): void;
  /** True while the answer is being carried out: both buttons are off and Esc waits. */
  busy?: boolean;
  /** What the main button says while busy, for example "Hiding...". */
  busyLabel?: string;
  /** Set when carrying out the answer failed: shown as a line, and the focus goes to the main button. */
  error?: string;
}

/**
 * A question asked in the page, in place of the browser's own box: a dialog over a scrim, in the Data-Confirm shape.
 * The "keep" button has the focus, so Enter does the safe thing. Esc, the scrim and "keep" all keep. Tab cycles the two buttons.
 * When it closes the focus goes back to the control that opened it.
 */
export function ConfirmBox({ title, children, keepLabel, confirmLabel, onKeep, onConfirm, busy, busyLabel, error }: Props) {
  const ids = useId();
  const box = useRef<HTMLDivElement>(null);
  const keep = useRef<HTMLButtonElement>(null);
  const main = useRef<HTMLButtonElement>(null);
  const latest = useRef({ onKeep, busy: Boolean(busy) });
  latest.current = { onKeep, busy: Boolean(busy) };
  const opener = useRef<Element | null>(typeof document === "undefined" ? null : document.activeElement);
  useEffect(() => {
    const root = document.getElementById("root");
    const had = root?.hasAttribute("inert") ?? false;
    root?.setAttribute("inert", "");
    keep.current?.focus();
    const on = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.stopPropagation(); event.preventDefault(); if (!latest.current.busy) latest.current.onKeep(); return; }
      if (event.key !== "Tab" || !box.current) return;
      const stops = [keep.current, main.current].filter((el): el is HTMLButtonElement => Boolean(el) && !el!.disabled);
      event.preventDefault();
      if (stops.length === 0) { box.current.focus(); return; }
      const at = stops.indexOf(document.activeElement as HTMLButtonElement);
      stops[(at + (event.shiftKey ? stops.length - 1 : 1)) % stops.length].focus();
    };
    document.addEventListener("keydown", on, true);
    const back = opener.current;
    return () => {
      document.removeEventListener("keydown", on, true);
      if (!had) root?.removeAttribute("inert");
      if (back instanceof HTMLElement && back.isConnected) {
        back.focus();
        // The opener can be a control that is only drawn while its row is hovered: then the focus goes to the row that holds it.
        if (document.activeElement !== back) back.closest<HTMLElement>("[tabindex]")?.focus();
      }
    };
  }, []);
  // Saving takes the buttons off, so the dialog itself holds the focus; a failure puts it on the main button.
  useEffect(() => { if (busy) box.current?.focus(); }, [busy]);
  useEffect(() => { if (error && !busy) main.current?.focus(); }, [error, busy]);
  return createPortal(
    <>
      <div className="confirmscrim" onClick={() => { if (!busy) onKeep(); }} />
      <div className="confirmbox" role="alertdialog" aria-modal="true" aria-labelledby={ids + "t"} aria-describedby={ids + "d"} tabIndex={-1} ref={box}>
        <b id={ids + "t"}>{title}</b>
        <p id={ids + "d"}>{children}</p>
        {error && <p className="confirmerr" role="alert">{error}</p>}
        <div className="confirmrow">
          <button type="button" ref={keep} disabled={busy} onClick={onKeep}>{keepLabel}</button>
          <button type="button" ref={main} className={"primary" + (busy ? " saving" : "")} disabled={busy} onClick={onConfirm}>{busy && <i className="ring12" aria-hidden="true" />}{busy && busyLabel ? busyLabel : confirmLabel}</button>
          <span className="muted">Esc cancels</span>
        </div>
      </div>
    </>,
    document.body
  );
}

/** The sentence under "Disconnect <app> on <host>?" (same words as the Apps board). */
export function disconnectText(watches: number): string {
  const first = watches === 0 ? "It has no watches." : watches === 1 ? "Its 1 watch stops reading values and waits until the program is connected again." : "Its " + watches.toLocaleString("en-GB") + " watches stop reading values and wait until the program is connected again.";
  return first + " The program keeps running. You can connect it again here.";
}
