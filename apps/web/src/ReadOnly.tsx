import { useEffect, useId, useRef, useState, type ReactNode } from "react";

/** The words every read-only screen uses (Data-Read-only board). */
export const ONLY_LOOK = "You can only look.";
export const NEED_CHANGE_ROLE = "the role Can look and change watches";

export const LockIcon = ({ size = 14 }: { size?: number }) => (
  <svg className="lockicon" viewBox="0 0 20 20" width={size} height={size} aria-hidden="true"><rect x="4.5" y="9" width="11" height="8" rx="2" /><path d="M7 9V6.5a3 3 0 0 1 6 0V9" /></svg>
);

interface OffProps {
  /** What the control would have done: "Hide this name...", "Stop selected". */
  children: ReactNode;
  /** Why it is off, in words. Read by screen readers as the description and shown when the control is pressed. */
  reason: string;
  label?: string;
  className?: string;
  title?: string;
}

/**
 * A control a person cannot use, drawn off (dashed edge, lock icon, muted text) but still on the screen and still reachable by keyboard.
 * It is aria-disabled, not disabled; its reason is the description; pressing it does nothing except show the reason.
 */
export function OffButton({ children, reason, label, className, title }: OffProps) {
  const id = useId();
  const [shown, setShown] = useState(false);
  const [said, setSaid] = useState("");
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!shown) return;
    const away = (event: Event) => { if (box.current && !box.current.contains(event.target as Node)) setShown(false); };
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") setShown(false); };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", key); };
  }, [shown]);
  return (
    <span className="offwrap" ref={box}>
      <button type="button" className={"offctl " + (className ?? "")} aria-disabled="true" aria-label={label} aria-describedby={id} title={title}
        onClick={(event) => { event.preventDefault(); event.stopPropagation(); setShown(true); setSaid(reason); }}
        onBlur={() => setShown(false)}>
        <LockIcon />{children}
      </button>
      <span id={id} className="sr-only">{reason}</span>
      {shown && <span className="offpop" aria-hidden="true">{reason}</span>}
      <span className="sr-only" role="status">{said}</span>
    </span>
  );
}
