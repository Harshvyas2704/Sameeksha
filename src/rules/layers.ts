// Layer detection and rule selection (D6). Pure: callers supply the text to scan.
import { BUILT_IN_LAYER_TRIGGERS } from "../config/defaults.js";
import type { Config } from "../config/index.js";
import { LAYERS, type Layer, type Rule } from "../types.js";

export type LayerTriggers = Readonly<Record<Layer, readonly string[]>>;

/**
 * Built-in triggers + each active rule's `detect` keywords (on the rule's layer) + the
 * repo's `layers.<LAYER>.add`. Lowercased and deduplicated.
 */
export function buildTriggers(
  rules: readonly Rule[],
  layerOverrides: Config["layers"],
): LayerTriggers {
  const triggers = {} as Record<Layer, readonly string[]>;
  for (const layer of LAYERS) {
    const keywords = [
      ...BUILT_IN_LAYER_TRIGGERS[layer],
      ...rules.filter((rule) => rule.layer === layer).flatMap((rule) => rule.detect),
      ...layerOverrides[layer].add,
    ];
    triggers[layer] = [...new Set(keywords.map((keyword) => keyword.toLowerCase()))];
  }
  return triggers;
}

/**
 * The layers whose triggers appear in any of the texts (`+` lines and import statements),
 * as case-insensitive substrings. GENERAL is always included. Returned in LAYERS order.
 */
export function detectLayers(texts: readonly string[], triggers: LayerTriggers): Layer[] {
  const lowered = texts.map((text) => text.toLowerCase());
  return LAYERS.filter(
    (layer) =>
      layer === "GENERAL" ||
      triggers[layer].some((keyword) => lowered.some((text) => text.includes(keyword))),
  );
}

/**
 * D6: with fewer than `threshold` active rules, send them all. Otherwise only the rules of
 * detected layers, plus GENERAL. Retired rules are never selected. Keeps file order.
 */
export function selectRules(
  rules: readonly Rule[],
  detected: readonly Layer[],
  threshold: number,
): Rule[] {
  const active = rules.filter((rule) => rule.status === "active");
  if (active.length < threshold) return active;
  return active.filter((rule) => rule.layer === "GENERAL" || detected.includes(rule.layer));
}
