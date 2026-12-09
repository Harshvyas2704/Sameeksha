import { describe, expect, it } from "vitest";
import { REVIEW_LIMITS } from "../../src/config/defaults.js";
import { REVIEW_JSON_SCHEMA, stripStepPrefix, validateReview } from "../../src/review/schema.js";

const valid = {
  path: "src/a.ts",
  quote: "await save(user);",
  line: 41,
  severity: "WARNING",
  layer: "API",
  ruleId: "API-01",
  title: "Unhandled error",
  body: "save() can reject and nothing catches it.",
  fixType: "NONE",
};

const run = (...comments: unknown[]) => validateReview({ summary: " Adds save. ", comments });

describe("validateReview (D4 schema v0, R3)", () => {
  it("accepts a valid comment and sets schemaVersion", () => {
    expect(run(valid)).toEqual({
      ok: true,
      result: { schemaVersion: 0, summary: "Adds save.", comments: [valid] },
      droppedComments: 0,
      dropReasons: {},
    });
  });

  it("COMMIT without fixCode is dropped; with it, kept", () => {
    expect(run({ ...valid, fixType: "COMMIT" })).toMatchObject({
      droppedComments: 1,
      dropReasons: { commitWithoutFix: 1 },
      result: { comments: [] },
    });
    expect(
      run({ ...valid, fixType: "COMMIT", fixCode: "await save(user).catch(report);" }),
    ).toMatchObject({
      droppedComments: 0,
    });
  });

  it("GUIDE without steps (or with an empty list) is dropped", () => {
    expect(run({ ...valid, fixType: "GUIDE" })).toMatchObject({ droppedComments: 1 });
    expect(run({ ...valid, fixType: "GUIDE", fixSteps: [] })).toMatchObject({
      droppedComments: 1,
      dropReasons: { guideWithoutSteps: 1 },
    });
    expect(run({ ...valid, fixType: "GUIDE", fixSteps: ["Wrap in try/catch."] })).toMatchObject({
      droppedComments: 0,
    });
  });

  it("unknown enum values are dropped", () => {
    const result = run(
      { ...valid, severity: "CRITICAL" },
      { ...valid, layer: "DATABASE" },
      { ...valid, fixType: "PATCH" },
      valid,
    );
    expect(result).toMatchObject({
      droppedComments: 3,
      dropReasons: { badSeverity: 1, badLayer: 1, badFixType: 1 },
      result: { comments: [valid] },
    });
  });

  it("bad numbers, empty text, overlong text and missing fields are dropped", () => {
    const noTitle: Partial<typeof valid> = { ...valid };
    delete noTitle.title;
    const result = run(
      { ...valid, line: 0 },
      { ...valid, line: 4.5 },
      { ...valid, startLine: 50 },
      { ...valid, title: "   " },
      { ...valid, body: "x".repeat(REVIEW_LIMITS.maxBodyChars + 1) },
      { ...valid, ruleId: undefined },
      noTitle,
      "not an object",
    );
    expect(result).toMatchObject({ droppedComments: 8, result: { comments: [] } });
    // Each drop is counted under the rule it broke; the counts add up to droppedComments.
    expect(result.ok && result.dropReasons).toEqual({
      badLine: 2,
      startAfterLine: 1,
      badTitle: 2,
      badBody: 1,
      badRuleId: 1,
      notObject: 1,
    });
  });

  it("ruleId may be null; optional fields left out are not added", () => {
    const result = run({ ...valid, ruleId: null });
    expect(result.ok && result.result.comments[0]).toEqual({ ...valid, ruleId: null });
    expect(result.ok && Object.keys(result.result.comments[0] ?? {})).not.toContain("fixCode");
  });

  it("comments past the limit are dropped", () => {
    const many = Array.from({ length: REVIEW_LIMITS.maxComments + 5 }, () => valid);
    expect(run(...many)).toMatchObject({ droppedComments: 5, dropReasons: { overLimit: 5 } });
  });

  it("removes the model's own step numbering, so steps are not numbered twice", () => {
    const result = run({
      ...valid,
      fixType: "GUIDE",
      fixSteps: ["1. Change innerHTML", "2) Escape it", "Step 3: Test it", "- Ship it", "Plain"],
    });
    expect(result.ok && result.result.comments[0]?.fixSteps).toEqual([
      "Change innerHTML",
      "Escape it",
      "Test it",
      "Ship it",
      "Plain",
    ]);
    // A step that is only a number is empty after stripping, so the comment is dropped.
    expect(run({ ...valid, fixType: "GUIDE", fixSteps: ["1."] })).toMatchObject({
      droppedComments: 1,
    });
  });

  it("stripStepPrefix removes one leading marker and nothing else", () => {
    expect(stripStepPrefix("1. 1. Change it")).toBe("1. Change it");
    expect(stripStepPrefix("10. Rename")).toBe("Rename");
    expect(stripStepPrefix("3.5 seconds is too long")).toBe("3.5 seconds is too long");
    expect(stripStepPrefix("2024 release")).toBe("2024 release");
    expect(stripStepPrefix("-1 is not a bullet")).toBe("-1 is not a bullet");
  });

  it("an invalid envelope fails the whole response", () => {
    expect(validateReview(null)).toEqual({ ok: false });
    expect(validateReview({ comments: [] })).toEqual({ ok: false });
    expect(validateReview({ summary: "x", comments: "none" })).toEqual({ ok: false });
    expect(validateReview([valid])).toEqual({ ok: false });
  });
});

describe("REVIEW_JSON_SCHEMA", () => {
  const item = REVIEW_JSON_SCHEMA.properties.comments.items;

  it("asks for quote before line, and comments before the summary", () => {
    const order = item.propertyOrdering as readonly string[];
    expect(order.indexOf("quote")).toBeLessThan(order.indexOf("line"));
    expect(REVIEW_JSON_SCHEMA.propertyOrdering).toEqual(["comments", "summary"]);
  });

  it("lists every property in the ordering", () => {
    expect([...item.propertyOrdering].sort()).toEqual(Object.keys(item.properties).sort());
  });
});
