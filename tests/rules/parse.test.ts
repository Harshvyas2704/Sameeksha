import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { activeRules, parseRules, RulesError } from "../../src/rules/index.js";

const md = (...lines: string[]): string => lines.join("\n") + "\n";

function errorOf(markdown: string): string {
  try {
    parseRules(markdown);
  } catch (error) {
    expect(error).toBeInstanceOf(RulesError);
    return (error as RulesError).message;
  }
  throw new Error("expected parseRules to throw");
}

const VALID = md(
  "# AI Review Rules",
  "",
  "Intro text for humans.",
  "",
  "## SEC-02: Store tokens in secure storage",
  "- layer: SECURITY",
  "- severity: BLOCKER",
  "- detect: AsyncStorage, localStorage , MMKV,",
  "",
  "Auth tokens go in Keychain.",
  "",
  "Bad:",
  "```ts",
  "## not a heading, just a comment in an example",
  "await AsyncStorage.setItem('token', token);",
  "```",
  "",
  "## NAV-02: Reset the stack on logout",
  "- layer: NAVIGATION",
  "- severity: WARNING",
  "- status: retired",
  "",
  "After logout, call navigation.reset.",
  "- note: this bullet is part of the body",
);

describe("parseRules: valid file", () => {
  it("parses every field", () => {
    const [sec, nav] = parseRules(VALID);
    expect(sec).toEqual({
      id: "SEC-02",
      title: "Store tokens in secure storage",
      layer: "SECURITY",
      severity: "BLOCKER",
      detect: ["AsyncStorage", "localStorage", "MMKV"],
      status: "active",
      body: [
        "Auth tokens go in Keychain.",
        "",
        "Bad:",
        "```ts",
        "## not a heading, just a comment in an example",
        "await AsyncStorage.setItem('token', token);",
        "```",
      ].join("\n"),
      line: 5,
    });
    expect(nav).toMatchObject({
      id: "NAV-02",
      status: "retired",
      detect: [],
      body: "After logout, call navigation.reset.\n- note: this bullet is part of the body",
      line: 18,
    });
  });

  it("activeRules leaves retired rules out", () => {
    expect(activeRules(parseRules(VALID)).map((rule) => rule.id)).toEqual(["SEC-02"]);
  });

  it("parses the shipped template", () => {
    const template = readFileSync(new URL("../../templates/ai-rules.md", import.meta.url), "utf8");
    const rules = parseRules(template);
    expect(rules.map((rule) => rule.id)).toEqual([
      "SEC-01",
      "SEC-02",
      "API-01",
      "API-02",
      "UI-01",
      "NAV-01",
      "NAV-02",
      "GEN-01",
    ]);
    // The format example inside the template's HTML comment is not a rule.
    expect(rules.find((rule) => rule.id.includes("<"))).toBeUndefined();
    expect(rules.find((rule) => rule.id === "API-02")?.detect).toEqual(["fetch(", "axios."]);
  });

  it("an empty file or a title only = no rules", () => {
    expect(parseRules("")).toEqual([]);
    expect(parseRules("# AI Review Rules\n\nNothing yet.\n")).toEqual([]);
  });

  it("handles CRLF line endings", () => {
    const rules = parseRules(VALID.replaceAll("\n", "\r\n"));
    expect(rules[0]?.detect).toEqual(["AsyncStorage", "localStorage", "MMKV"]);
    expect(rules[0]?.body).not.toContain("\r");
  });

  it("strips HTML comments from the body and keeps line numbers", () => {
    const rules = parseRules(
      md(
        "<!--",
        "## GEN-99: commented out",
        "-->",
        "## GEN-01: Await every promise",
        "- layer: GENERAL",
        "- severity: WARNING",
        "",
        "Await async calls. <!-- note for the lead -->Handle errors.",
      ),
    );
    expect(rules).toHaveLength(1);
    expect(rules[0]).toMatchObject({
      id: "GEN-01",
      line: 4,
      body: "Await async calls. Handle errors.",
    });
  });

  it("allows ### subheadings inside a rule", () => {
    const rules = parseRules(
      md("## UI-01: Title", "- layer: UI", "- severity: NITPICK", "", "Text.", "### Bad", "x"),
    );
    expect(rules[0]?.body).toBe("Text.\n### Bad\nx");
  });
});

describe("parseRules: invalid file", () => {
  it("duplicate ID", () => {
    const message = errorOf(
      md(
        "## SEC-01: A",
        "- layer: SECURITY",
        "- severity: BLOCKER",
        "",
        "Text.",
        "## SEC-01: B",
        "- layer: SECURITY",
        "- severity: WARNING",
        "",
        "Text.",
      ),
    );
    expect(message).toContain("line 6: SEC-01: ID already used on line 1");
  });

  it("a retired ID stays reserved, also with different zero padding", () => {
    const message = errorOf(
      md(
        "## NAV-02: Old",
        "- layer: NAVIGATION",
        "- severity: WARNING",
        "- status: retired",
        "",
        "Text.",
        "## NAV-2: New",
        "- layer: NAVIGATION",
        "- severity: WARNING",
        "",
        "Text.",
      ),
    );
    expect(message).toContain(
      "line 7: NAV-2: ID already used on line 1 (retired IDs stay reserved)",
    );
  });

  it("unknown layer, bad severity, bad status", () => {
    const message = errorOf(
      md(
        "## SEC-01: A",
        "- layer: SECURTY",
        "- severity: CRITICAL",
        "- status: paused",
        "",
        "Text.",
      ),
    );
    expect(message).toContain(
      "line 2: layer must be one of: SECURITY, API, UI, NAVIGATION, GENERAL",
    );
    expect(message).toContain("line 3: severity must be one of: BLOCKER, WARNING, NITPICK");
    expect(message).toContain("line 4: status must be one of: active, retired");
  });

  it("prefix does not match the layer", () => {
    const message = errorOf(
      md("## UI-03: Wrong prefix", "- layer: SECURITY", "- severity: WARNING", "", "Text."),
    );
    expect(message).toContain("line 1: UI-03: layer SECURITY needs the ID prefix SEC-");
  });

  it("unknown prefix", () => {
    const message = errorOf(
      md("## FOO-01: X", "- layer: SECURTY", "- severity: WARNING", "", "T."),
    );
    expect(message).toContain("FOO-01: unknown ID prefix");
  });

  it("missing required fields and empty body", () => {
    const message = errorOf(md("## API-01: Nothing here", ""));
    expect(message).toContain('line 1: missing field "layer"');
    expect(message).toContain('line 1: missing field "severity"');
    expect(message).toContain("line 1: API-01: add a sentence explaining the rule");
  });

  it("unknown or repeated field", () => {
    const message = errorOf(
      md(
        "## API-01: X",
        "- layer: API",
        "- layer: API",
        "- severity: WARNING",
        "- detects: fetch",
        "",
        "Text.",
      ),
    );
    expect(message).toContain('line 3: field "layer" is set twice');
    expect(message).toContain(
      'line 5: unknown field "detects" (expected one of: layer, severity, detect, status)',
    );
  });

  it("a ## heading that is not a rule", () => {
    expect(errorOf(md("## Notes", "Some text."))).toContain(
      'line 1: every "##" heading must be a rule like "## SEC-01: Short title"',
    );
    expect(errorOf(md("## sec-01: lowercase", "- layer: SECURITY"))).toContain("line 1: every");
  });

  it("reports every problem at once, sorted by line, with the file name", () => {
    let message = "";
    try {
      parseRules(
        md("## Notes", "", "## API-01: X", "- layer: API", "- severity: LOUD", "", "Text."),
        ".github/rules.md",
      );
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toBe(
      [
        ".github/rules.md is invalid:",
        '  - line 1: every "##" heading must be a rule like "## SEC-01: Short title"',
        "  - line 5: severity must be one of: BLOCKER, WARNING, NITPICK",
      ].join("\n"),
    );
  });
});
