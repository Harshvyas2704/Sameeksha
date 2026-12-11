import { describe, expect, it } from "vitest";
import { applyFixRules } from "../../src/review/fixRules.js";
import type { Comment } from "../../src/types.js";
import { changedFile, comment, hunk } from "./fixtures.js";

const FILE = changedFile("src/a.ts", [
  hunk(10, [
    "  const user = await load(id);",
    "  save(user);",
    "  if (user) {",
    "    log(user);",
    "  }",
  ]),
  hunk(40, ["  return user;"]),
]);

const commit = (overrides: Partial<Comment>): Comment =>
  comment({ fixType: "COMMIT", fixCode: "  await save(user);", ...overrides });

const run = (...comments: Comment[]) => applyFixRules(comments, [FILE]);

describe("applyFixRules", () => {
  it("keeps a valid single-line COMMIT", () => {
    const fix = commit({});
    expect(run(fix)).toEqual({ comments: [fix], downgraded: {} });
  });

  it("keeps a valid multi-line COMMIT whose brackets balance like the original", () => {
    const fix = commit({
      startLine: 12,
      line: 14,
      fixCode: "  if (user !== null) {\n    log(user.id);\n  }",
    });
    expect(run(fix).comments).toEqual([fix]);
  });

  it("leaves GUIDE and NONE untouched", () => {
    const guide = comment({ line: 99 });
    const none = comment({ fixType: "NONE", layer: "SECURITY", severity: "BLOCKER" });
    expect(run(guide, none)).toEqual({ comments: [guide, none], downgraded: {} });
  });

  describe("badRange", () => {
    it.each([
      ["line is not a + line", { line: 20 }],
      ["range crosses a gap between hunks", { startLine: 14, line: 40 }],
      ["file is not in the diff", { path: "src/other.ts" }],
    ])("downgrades when %s", (_, overrides) => {
      const result = run(commit(overrides));
      expect(result.downgraded).toEqual({ badRange: 1 });
      expect(result.comments[0]).toMatchObject({
        fixType: "GUIDE",
        fixCode: "  await save(user);",
      });
      expect(result.comments[0]?.fixSteps?.[0]).toMatch(/^Replace lines/);
    });
  });

  describe("securityBlocker", () => {
    it("downgrades a SECURITY BLOCKER by default", () => {
      const result = run(commit({ layer: "SECURITY", severity: "BLOCKER" }));
      expect(result.downgraded).toEqual({ securityBlocker: 1 });
      expect(result.comments[0]?.fixType).toBe("GUIDE");
    });

    it("keeps a SECURITY WARNING and a non-security BLOCKER as COMMIT", () => {
      const warning = commit({ layer: "SECURITY", severity: "WARNING" });
      const blocker = commit({ layer: "API", severity: "BLOCKER" });
      expect(run(warning, blocker).comments).toEqual([warning, blocker]);
    });
  });

  describe("outsideLines", () => {
    it("downgrades a fix that needs an import", () => {
      const result = run(
        commit({ fixCode: 'import { saveSafe } from "./db";\n  saveSafe(user);' }),
      );
      expect(result.downgraded).toEqual({ outsideLines: 1 });
      expect(result.comments[0]?.fixSteps?.[0]).toMatch(/outside these lines/);
    });

    it("downgrades `export … from`", () => {
      const result = run(commit({ fixCode: 'export { save } from "./db";' }));
      expect(result.downgraded).toEqual({ outsideLines: 1 });
    });

    it.each([
      ["opens a block it does not close", "  if (user) {\n    save(user);"],
      ["closes a block it did not open", "  save(user);\n  }"],
      ["leaves a call open", "  save(user,"],
    ])("downgrades a fix that %s", (_, fixCode) => {
      expect(run(commit({ fixCode })).downgraded).toEqual({ outsideLines: 1 });
    });

    it("ignores brackets inside strings and line comments", () => {
      const fix = commit({ fixCode: '  save(user, "(}"); // keep ) here' });
      expect(run(fix).comments).toEqual([fix]);
    });

    it("keeps a fix whose original was already unbalanced the same way", () => {
      const fix = commit({ line: 12, quote: "if (user) {", fixCode: "  if (user != null) {" });
      expect(run(fix).comments).toEqual([fix]);
    });
  });

  it("keeps the model's own steps when downgrading", () => {
    const result = run(commit({ line: 20, fixSteps: ["Do it by hand."] }));
    expect(result.comments[0]?.fixSteps).toEqual(["Do it by hand."]);
  });

  it("counts reasons over many comments and keeps order", () => {
    const result = run(
      commit({ line: 20 }),
      commit({}),
      commit({ layer: "SECURITY", severity: "BLOCKER" }),
      commit({ fixCode: "  save(user" }),
    );
    expect(result.comments.map((c) => c.fixType)).toEqual(["GUIDE", "COMMIT", "GUIDE", "GUIDE"]);
    expect(result.downgraded).toEqual({ badRange: 1, securityBlocker: 1, outsideLines: 1 });
  });
});
