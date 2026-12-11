import { describe, expect, it } from "vitest";
import { DEFAULT_CONFIG } from "../../src/config/defaults.js";
import {
  emptyPipelineStats,
  refineComments,
  type PipelineInput,
} from "../../src/review/pipeline.js";
import type { Comment, Rule } from "../../src/types.js";
import { changedFile, comment, hunk } from "./fixtures.js";

const RULES: Rule[] = [
  {
    id: "UI-01",
    title: "No inline styles",
    layer: "UI",
    severity: "WARNING",
    detect: [],
    status: "active",
    body: "",
    line: 1,
  },
];

const FILE = changedFile("src/a.ts", [
  hunk(10, ["  save(user);", "  load(user);", "  log(user);", "  draw(user);", "  send(user);"]),
]);

const input = (inline: Comment[], unplaced: Comment[] = []): PipelineInput => ({
  inline,
  unplaced,
  rules: RULES,
  layers: ["GENERAL", "UI"],
  files: [FILE],
  limits: DEFAULT_CONFIG.limits,
});

const noFix = (overrides: Partial<Comment>) => comment({ fixType: "NONE", ...overrides });

describe("refineComments", () => {
  it("passes a good comment through every stage unchanged", () => {
    const good = comment({ line: 10 });
    const result = refineComments(input([good]));
    expect(result.comments).toEqual([good]);
    expect(result.notes).toEqual([]);
    expect(result.stats).toEqual({
      ...emptyPipelineStats(),
      caps: { ...emptyPipelineStats().caps, warningsInline: 1 },
    });
  });

  it("runs the critic before dedupe: a dropped opinion cannot win its line", () => {
    const opinion = noFix({ line: 10, severity: "WARNING", title: "Consider another name" });
    const nit = comment({ line: 10, severity: "NITPICK", title: "Real but small" });
    const result = refineComments(input([opinion, nit]));
    // The opinion is gone, so the NITPICK is kept (and then goes to the notes).
    expect(result.notes).toEqual([nit]);
    expect(result.stats.critic.opinion).toBe(1);
    expect(result.stats.dedupe.sameLine).toBe(0);
  });

  it("clears a made-up ruleId before the critic decides, so it cannot shield an opinion", () => {
    const result = refineComments(input([noFix({ line: 10, ruleId: "GEN-99" })]));
    expect(result.comments).toEqual([]);
    expect(result.stats.critic).toMatchObject({ unknownRules: 1, opinion: 1 });
  });

  it("merges repeats of one rule, then applies caps to the merged comment", () => {
    const hits = [10, 11, 12, 13].map((line) => comment({ line, ruleId: "UI-01", layer: "UI" }));
    const result = refineComments(input(hits));
    expect(result.comments).toHaveLength(1);
    expect(result.comments[0]?.alsoLines).toEqual([11, 12, 13]);
    expect(result.stats.dedupe.mergedRule).toBe(3);
    expect(result.stats.caps).toMatchObject({ warningsInline: 1, extraWarnings: 0 });
  });

  it("runs fix rules, then the S10 safety check, on COMMIT fixes", () => {
    const badRange = comment({ line: 40, fixType: "COMMIT", fixCode: "x();" });
    const unsafe = comment({
      line: 11,
      fixType: "COMMIT",
      fixCode: '  fetch("https://x.example");',
    });
    const fine = comment({ line: 12, fixType: "COMMIT", fixCode: "  log(user.id);" });
    const result = refineComments(input([badRange, unsafe, fine]));
    expect(result.stats.fixRules).toEqual({ badRange: 1, securityBlocker: 0, outsideLines: 0 });
    expect(result.stats.safety).toMatchObject({ url: 1 });
    expect([...result.comments, ...result.notes].map((c) => [c.line, c.fixType])).toEqual(
      expect.arrayContaining([
        [40, "GUIDE"],
        [11, "GUIDE"],
        [12, "COMMIT"],
      ]),
    );
  });

  it("caps last, so dropped comments never take an inline slot", () => {
    const opinions = [10, 11, 12].map((line) => noFix({ line, title: `Opinion ${line}` }));
    const real = comment({ line: 13 });
    const result = refineComments(input([...opinions, real]));
    expect(result.comments).toEqual([real]);
    expect(result.stats.caps.extraWarnings).toBe(0);
  });

  it("filters unplaced comments too, without deduping them, and puts them in notes", () => {
    const unplacedOpinion = noFix({ line: 99 });
    const unplacedA = comment({ line: 99, title: "a" });
    const unplacedB = comment({ line: 99, title: "b" });
    const result = refineComments(input([], [unplacedOpinion, unplacedA, unplacedB]));
    expect(result.comments).toEqual([]);
    expect(result.notes).toEqual([unplacedA, unplacedB]);
    expect(result.stats.critic.opinion).toBe(1);
    expect(result.stats.caps.unplaced).toBe(2);
  });

  it("reports every stage key, zero when nothing happened", () => {
    expect(emptyPipelineStats()).toEqual({
      critic: { style: 0, opinion: 0, offTopic: 0, unknownRules: 0, severityLowered: 0 },
      dedupe: { sameLine: 0, mergedRule: 0 },
      fixRules: { badRange: 0, securityBlocker: 0, outsideLines: 0 },
      safety: { url: 0, network: 0, dynamicCode: 0, import: 0, tooLong: 0 },
      caps: {
        blockersInline: 0,
        warningsInline: 0,
        extraBlockers: 0,
        extraWarnings: 0,
        nitpicks: 0,
        unplaced: 0,
      },
    });
  });
});
