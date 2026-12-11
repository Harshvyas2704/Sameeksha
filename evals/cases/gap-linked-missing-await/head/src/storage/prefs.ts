import { cache } from "./cache";
import { uploadPrefs } from "./remote";

export interface Prefs {
  notifications: boolean;
  theme: "light" | "dark";
}

export const DEFAULT_PREFS: Prefs = { notifications: true, theme: "light" };

export async function savePrefs(prefs: Prefs): Promise<void> {
  cache.set("prefs", prefs);
  await uploadPrefs(prefs);
}
