import type { KeyValueStore } from "./types";

export type ThemeChoice = "light" | "dark" | "system";

export function themeChoice(store: KeyValueStore): ThemeChoice {
  const saved = store.get("lupa.theme");
  return saved === "light" || saved === "dark" ? saved : "system";
}

export function themeIsDark(choice: ThemeChoice, systemDark: boolean): boolean {
  return choice === "dark" || (choice === "system" && systemDark);
}

export function themeLabel(dark: boolean): string {
  return dark ? "Switch to light theme" : "Switch to dark theme";
}
