import { useState } from "react";
import type { Probe } from "./lupa";
import { mem } from "./lupa";

/** True until the person pressed Hide, and only for someone who has not started a watch yet. */
export function guideWanted(probes: Probe[], app: string, me: string): boolean {
  const hidden = mem.get("lupa.guide") === "done";
  return !hidden && !probes.some((p) => p.app === app && p.createdBy === me);
}

const STEPS: [string, string][] = [
  ["Open a class", "Search for the class you suspect and open it."],
  ["Pick the lines", "Click a line of code, or drag over several lines to take a block. Then press the Watch button that appears under them."],
  ["Make it run", "Use your application so that this code runs. The values show up here, on the lines, by themselves."]
];

/** The three first-run steps; `at` is the one the person is on now. Hide remembers the choice on this device. */
export function Guide({ at }: { at: number }) {
  const [hidden, setHidden] = useState(false);
  if (hidden) return null;
  return (
    <div className="guide">
      {STEPS.map(([head, body], index) => (
        <div key={head} className={"gstep" + (index + 1 === at ? " now" : index + 1 < at ? " done" : "")}>
          <i>{index + 1 < at ? "✓" : String(index + 1)}</i>
          <span><b>{head}</b><small>{body}</small></span>
        </div>
      ))}
      <button type="button" className="small" aria-label="Hide these steps" onClick={() => { mem.set("lupa.guide", "done"); setHidden(true); }}>Hide</button>
    </div>
  );
}
