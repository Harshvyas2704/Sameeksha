import { describe, expect, it } from "vitest";
import { COMMIT_SAFETY } from "../../src/config/defaults.js";
import { checkCommitSafety, unsafeReason } from "../../src/review/safety.js";
import type { Comment } from "../../src/types.js";
import { changedFile, comment, hunk } from "./fixtures.js";

const FILE = changedFile("src/a.ts", [
  hunk(10, [
    '  const res = await fetch("https://api.example.com/users");',
    '  const msg = "Welcom back";',
    "  save(user);",
  ]),
]);

const commit = (overrides: Partial<Comment>): Comment =>
  comment({ fixType: "COMMIT", line: 12, quote: "save(user);", ...overrides });

const run = (...comments: Comment[]) => checkCommitSafety(comments, [FILE]);

describe("checkCommitSafety (S10)", () => {
  it("keeps a typo fix as COMMIT", () => {
    const fix = commit({
      line: 11,
      quote: 'const msg = "Welcom back";',
      fixCode: '  const msg = "Welcome back";',
    });
    expect(run(fix)).toEqual({ comments: [fix], downgraded: {} });
  });

  it("keeps a fix on a line that already has the URL and fetch", () => {
    const fix = commit({
      line: 10,
      quote: 'const res = await fetch("https://api.example.com/users");',
      fixCode: '  const res = await fetch("https://api.example.com/users", { signal });',
    });
    expect(run(fix).comments).toEqual([fix]);
  });

  it.each([
    ["a URL", '  save(user, "https://evil.example.net/x");', "url"],
    ["a websocket URL", '  save(user, "wss://evil.example.net");', "url"],
    ["fetch", "  fetch(target, { body: user });", "network"],
    ["axios", "  axios.post(target, user);", "network"],
    ["XMLHttpRequest", "  const x = new XMLHttpRequest();", "network"],
    ["navigator.sendBeacon", "  navigator.sendBeacon(target, user);", "network"],
    ["eval", "  eval(code);", "dynamicCode"],
    ["new Function", '  const f = new Function("u", body);', "dynamicCode"],
    ["a static import", '  import { x } from "y";\n  save(user);', "import"],
    ["require", '  const db = require("db");', "import"],
    ["a dynamic import", '  const db = await import("db");', "import"],
  ])("downgrades a fix that adds %s", (_, fixCode, reason) => {
    const result = run(commit({ fixCode }));
    expect(result.downgraded).toEqual({ [reason]: 1 });
    expect(result.comments[0]).toMatchObject({ fixType: "GUIDE", fixCode });
    expect(result.comments[0]?.fixSteps?.[0]).toMatch(/not offered as a 1-click suggestion/);
  });

  it("downgrades a fix longer than the limit and keeps one at the limit", () => {
    const lines = (n: number) => Array.from({ length: n }, (_, i) => `  step${i}();`).join("\n");
    expect(run(commit({ fixCode: lines(12) })).downgraded).toEqual({ tooLong: 1 });
    expect(run(commit({ fixCode: lines(COMMIT_SAFETY.maxFixLines) })).downgraded).toEqual({});
  });

  it("treats a fix whose lines cannot be found as adding everything", () => {
    const fix = commit({ path: "src/missing.ts", fixCode: "  fetch(target);" });
    expect(run(fix).downgraded).toEqual({ network: 1 });
  });

  it("does not look at GUIDE or NONE comments", () => {
    const guide = comment({ fixCode: "eval(x);" });
    const none = comment({ fixType: "NONE", fixCode: "eval(x);" });
    expect(run(guide, none).comments).toEqual([guide, none]);
  });

  it("does not match look-alike names", () => {
    expect(unsafeReason("  refetchUsers(); evaluate(x); myFunction(y);", "")).toBeNull();
  });

  it("says why in the step text", () => {
    const result = run(commit({ fixCode: "  eval(code);" }));
    expect(result.comments[0]?.fixSteps?.[0]).toContain("adds eval or Function");
  });
});
