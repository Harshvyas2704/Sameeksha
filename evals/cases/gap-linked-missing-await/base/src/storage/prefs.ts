import { cache } from "./cache";

export interface Prefs {
  notifications: boolean;
  theme: "light" | "dark";
}

export const DEFAULT_PREFS: Prefs = { notifications: true, theme: "light" };

export function savePrefs(prefs: Prefs): void {
  cache.set("prefs", prefs);
}
