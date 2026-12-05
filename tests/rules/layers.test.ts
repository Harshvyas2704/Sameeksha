import { describe, expect, it } from "vitest";
import { DEFAULT_CONFIG } from "../../src/config/index.js";
import { buildTriggers, detectLayers, selectRules } from "../../src/rules/layers.js";
import type { Layer, Rule } from "../../src/types.js";

function rule(id: string, layer: Layer, overrides: Partial<Rule> = {}): Rule {
  return {
    id,
    title: "Title",
    layer,
    severity: "WARNING",
    detect: [],
    status: "active",
    body: "Text.",
    line: 1,
    ...overrides,
  };
}

const builtIn = buildTriggers([], DEFAULT_CONFIG.layers);

describe("detectLayers", () => {
  it("logout example: SECURITY + NAVIGATION, not UI or API", () => {
    const changed = [
      "export async function logout(navigation: Nav) {",
      '  await AsyncStorage.removeItem("token");',
      '  navigation.reset({ index: 0, routes: [{ name: "Login" }] });',
      "}",
    ];
    expect(detectLayers(changed, builtIn)).toEqual(["SECURITY", "NAVIGATION", "GENERAL"]);
  });

  it("GENERAL is always on, even for an empty change", () => {
    expect(detectLayers([], builtIn)).toEqual(["GENERAL"]);
    expect(detectLayers(["const total = a + b;"], builtIn)).toEqual(["GENERAL"]);
  });

  it("matches case-insensitively", () => {
    expect(detectLayers(["const r = await FETCH(url);"], builtIn)).toContain("API");
    expect(detectLayers(["<View style={s.row}>"], builtIn)).toContain("UI");
  });

  it("an import alone turns a layer on", () => {
    expect(detectLayers(['import { useRouter } from "expo-router"'], builtIn)).toContain(
      "NAVIGATION",
    );
  });

  it("returns layers in LAYERS order", () => {
    const texts = ["router.push('/home')", "<View />", "axios.get(u)", "jwt.sign(p)"];
    expect(detectLayers(texts, builtIn)).toEqual([
      "SECURITY",
      "API",
      "UI",
      "NAVIGATION",
      "GENERAL",
    ]);
  });
});

describe("buildTriggers", () => {
  it("a rule's detect keyword turns its layer on", () => {
    const text = ["const p = usePaymentSheet();"];
    expect(detectLayers(text, builtIn)).not.toContain("API");
    const triggers = buildTriggers(
      [rule("API-07", "API", { detect: ["usePaymentSheet"] })],
      DEFAULT_CONFIG.layers,
    );
    expect(detectLayers(text, triggers)).toContain("API");
  });

  it("config layers.<LAYER>.add adds triggers", () => {
    const text = ["goToScreen('Home')"];
    expect(detectLayers(text, builtIn)).not.toContain("NAVIGATION");
    const layers = { ...DEFAULT_CONFIG.layers, NAVIGATION: { add: ["goToScreen"] } };
    expect(detectLayers(text, buildTriggers([], layers))).toContain("NAVIGATION");
  });

  it("keeps the built-in triggers when adding, lowercased and deduplicated", () => {
    const layers = { ...DEFAULT_CONFIG.layers, SECURITY: { add: ["Token", "vault"] } };
    const triggers = buildTriggers([], layers);
    expect(triggers.SECURITY).toContain("password");
    expect(triggers.SECURITY).toContain("vault");
    expect(triggers.SECURITY.filter((keyword) => keyword === "token")).toHaveLength(1);
  });
});

describe("selectRules", () => {
  const few = [
    rule("SEC-01", "SECURITY"),
    rule("UI-01", "UI"),
    rule("GEN-01", "GENERAL"),
    rule("NAV-01", "NAVIGATION", { status: "retired" }),
  ];

  it("fewer active rules than the threshold: all active rules are sent", () => {
    expect(selectRules(few, ["GENERAL"], 25).map((r) => r.id)).toEqual([
      "SEC-01",
      "UI-01",
      "GEN-01",
    ]);
  });

  it("at or above the threshold: detected layers + GENERAL only", () => {
    // 3 active rules, threshold 3: filtering starts exactly at the threshold.
    expect(selectRules(few, ["SECURITY", "GENERAL"], 3).map((r) => r.id)).toEqual([
      "SEC-01",
      "GEN-01",
    ]);
  });

  it("GENERAL rules are kept even if GENERAL is missing from the detected list", () => {
    expect(selectRules(few, [], 1).map((r) => r.id)).toEqual(["GEN-01"]);
  });

  it("retired rules are never sent", () => {
    const ids = selectRules(few, ["NAVIGATION", "GENERAL"], 1).map((r) => r.id);
    expect(ids).not.toContain("NAV-01");
  });

  it("works with 25+ rules (the default threshold)", () => {
    const many = Array.from({ length: 30 }, (_, i) => rule(`UI-${i + 1}`, i < 25 ? "UI" : "API"));
    const selected = selectRules(
      many,
      ["API", "GENERAL"],
      DEFAULT_CONFIG.limits.ruleFilterThreshold,
    );
    expect(selected).toHaveLength(5);
    expect(selected.every((r) => r.layer === "API")).toBe(true);
  });
});
