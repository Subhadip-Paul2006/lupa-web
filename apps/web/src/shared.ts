import type { Probe, View } from "@lupa/core";
import type { AppInfo, Me } from "./lupa";

/** What every screen is given by the app shell. */
export interface Shared {
  app: string;
  me: Me;
  probes: Probe[];
  apps: AppInfo[];
  go(view: View): void;
  /** The bar under the top bar. Empty text clears it. */
  setStatus(text: string): void;
  /** Reads the applications and watches again. */
  refresh(): Promise<void>;
}
