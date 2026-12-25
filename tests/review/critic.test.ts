import { describe, expect, it } from "vitest";
import { STYLE_TITLE_PHRASES } from "../../src/config/defaults.js";
import { criticFilter } from "../../src/review/critic.js";
import type { Comment, Layer, Rule } from "../../src/types.js";
import { comment } from "./fixtures.js";

const rule = (overrides: Partial<Rule>): Rule => ({
  id: "SEC-01",
  title: "No secrets in logs",
  layer: "SECURITY",
  severity: "BLOCKER",
  detect: [],
  status: "active",
  body: "",
  line: 1,
  ...overrides,
});

const RULES: Rule[] = [
  rule({}),
  rule({ id: "UI-01", title: "No inline styles", layer: "UI", severity: "WARNING" }),
];

const run = (comments: Comment[], layers: Layer[] = ["GENERAL"]) =>
  criticFilter(comments, { rules: RULES, layers });

describe("criticFilter", () => {
  it("keeps a real bug untouched", () => {
    const bug = comment({});
    const result = run([bug]);
    expect(result).toEqual({ comments: [bug], dropped: {}, unknownRules: 0, severityLowered: 0 });
  });

  describe("style", () => {
    it.each([
      "Inconsistent indentation",
      "Missing semicolons",
      "Improve readability of this block",
      "Follow the naming convention for hooks",
      "Line too long",
      "Code style: prefer arrow functions",
    ])("drops %j", (title) => {
      const result = run([comment({ title, severity: "NITPICK" })]);
      expect(result.comments).toEqual([]);
      expect(result.dropped).toEqual({ style: 1 });
    });

    it.each([
      "Date formatting uses the wrong timezone",
      "Inline style object recreated each render",
      "Renamed prop breaks callers",
      "Typo in button label",
    ])("keeps a real issue whose title only looks like style: %j", (title) => {
      expect(run([comment({ title })]).comments).toHaveLength(1);
    });

    it("matches whole words only", () => {
      expect(run([comment({ title: "Unreadability score" })]).comments).toHaveLength(1);
    });

    it("never drops a BLOCKER or a rule-backed comment as style", () => {
      const blocker = comment({
        title: "Indentation hides that return is outside the if",
        severity: "BLOCKER",
      });
      const ruled = comment({ title: "Naming convention", ruleId: "UI-01", layer: "UI" });
      expect(run([blocker, ruled], ["UI"]).comments).toHaveLength(2);
    });

    it("every configured phrase is detected", () => {
      for (const phrase of STYLE_TITLE_PHRASES) {
        expect(run([comment({ title: `About ${phrase} here` })]).dropped, phrase).toEqual({
          style: 1,
        });
      }
    });
  });

  describe("opinion", () => {
    it("drops NONE + no rule + not BLOCKER", () => {
      const result = run([
        comment({ fixType: "NONE", severity: "WARNING" }),
        comment({ fixType: "NONE", severity: "NITPICK" }),
      ]);
      expect(result.comments).toEqual([]);
      expect(result.dropped).toEqual({ opinion: 2 });
    });

    it("keeps a BLOCKER with no rule and no fix", () => {
      const blocker = comment({ fixType: "NONE", severity: "BLOCKER" });
      expect(run([blocker]).comments).toEqual([blocker]);
    });

    it("keeps NONE when a known rule backs it", () => {
      const ruled = comment({ fixType: "NONE", ruleId: "UI-01", layer: "UI" });
      expect(run([ruled], ["UI"]).comments).toHaveLength(1);
    });

    it("drops NONE when the rule it cites is made up", () => {
      const result = run([comment({ fixType: "NONE", ruleId: "GEN-99" })]);
      expect(result.dropped).toEqual({ opinion: 1 });
      expect(result.unknownRules).toBe(1);
    });
  });

  describe("off-topic", () => {
    it("drops a no-rule comment on a layer the PR does not touch", () => {
      const result = run([comment({ layer: "NAVIGATION" })], ["GENERAL", "UI"]);
      expect(result.comments).toEqual([]);
      expect(result.dropped).toEqual({ offTopic: 1 });
    });

    it("keeps it when the layer was detected", () => {
      expect(run([comment({ layer: "UI" })], ["GENERAL", "UI"]).comments).toHaveLength(1);
    });

    it("keeps it when a known rule backs it", () => {
      expect(run([comment({ layer: "UI", ruleId: "UI-01" })], ["GENERAL"]).comments).toHaveLength(
        1,
      );
    });

    it("treats GENERAL as always detected", () => {
      expect(run([comment({ layer: "GENERAL" })], []).comments).toHaveLength(1);
    });

    it("keeps a BLOCKER with no rule on an undetected layer (P2-18)", () => {
      // The eval's leaked-key case: SECURITY was not detected, the leak is still real.
      const leak = comment({
        layer: "SECURITY",
        severity: "BLOCKER",
        title: "API key written to logs",
      });
      const result = run([leak], ["GENERAL", "API"]);
      expect(result.comments).toEqual([leak]);
      expect(result.dropped).toEqual({});
    });

    it("still drops a no-rule WARNING or NITPICK on an undetected layer", () => {
      const result = run([
        comment({ layer: "SECURITY", severity: "WARNING" }),
        comment({ layer: "SECURITY", severity: "NITPICK" }),
      ]);
      expect(result.dropped).toEqual({ offTopic: 2 });
    });
  });

  describe("ruleId", () => {
    it("sets an unknown ruleId to null and keeps the comment", () => {
      const result = run([comment({ ruleId: "GEN-42" })]);
      expect(result.comments).toEqual([comment({ ruleId: null })]);
      expect(result.unknownRules).toBe(1);
    });

    it("treats a rule that was not sent (e.g. retired) as unknown", () => {
      const result = criticFilter([comment({ ruleId: "SEC-01", layer: "SECURITY" })], {
        rules: [],
        layers: ["GENERAL", "SECURITY"],
      });
      expect(result.comments[0]?.ruleId).toBeNull();
    });

    it("matches rule IDs case-insensitively and writes the canonical ID", () => {
      const result = run([comment({ ruleId: " sec-01 ", layer: "SECURITY" })], ["SECURITY"]);
      expect(result.comments[0]?.ruleId).toBe("SEC-01");
      expect(result.unknownRules).toBe(0);
    });
  });

  describe("severity", () => {
    it("lowers severity above the rule default", () => {
      const result = run([comment({ ruleId: "UI-01", layer: "UI", severity: "BLOCKER" })], ["UI"]);
      expect(result.comments[0]?.severity).toBe("WARNING");
      expect(result.severityLowered).toBe(1);
    });

    it("keeps severity at or below the default", () => {
      const result = run(
        [
          comment({ ruleId: "UI-01", layer: "UI", severity: "WARNING" }),
          comment({ ruleId: "UI-01", layer: "UI", severity: "NITPICK" }),
        ],
        ["UI"],
      );
      expect(result.comments.map((c) => c.severity)).toEqual(["WARNING", "NITPICK"]);
      expect(result.severityLowered).toBe(0);
    });

    it("does not change severity of a comment with no rule", () => {
      expect(run([comment({ severity: "BLOCKER" })]).comments[0]?.severity).toBe("BLOCKER");
    });
  });

  it("counts mixed drops by reason and keeps input order", () => {
    const keepA = comment({ line: 1 });
    const keepB = comment({ line: 3, severity: "BLOCKER", fixType: "NONE" });
    const result = run([
      keepA,
      comment({ line: 2, title: "Trailing commas" }),
      keepB,
      comment({ line: 4, fixType: "NONE" }),
      comment({ line: 5, layer: "API" }),
      comment({ line: 6, layer: "API" }),
    ]);
    expect(result.comments).toEqual([keepA, keepB]);
    expect(result.dropped).toEqual({ style: 1, opinion: 1, offTopic: 2 });
  });

  it("does not mutate its input", () => {
    const input = comment({ ruleId: "UI-01", layer: "UI", severity: "BLOCKER" });
    const copy = structuredClone(input);
    run([input], ["UI"]);
    expect(input).toEqual(copy);
  });
});
