import { describe, expect, it } from "vitest";
import { parseEvalArgs } from "../../src/eval/args.js";

describe("parseEvalArgs", () => {
  it("defaults: all cases, config model, no delay", () => {
    expect(parseEvalArgs([])).toEqual({
      command: "run",
      caseIds: [],
      model: undefined,
      delaySeconds: 0,
      resumeFile: undefined,
    });
  });

  it("reads --case, --model and --delay", () => {
    expect(
      parseEvalArgs(["--case", " a-one ,b-two,", "--model", "gemini-3.5-flash", "--delay", "60"]),
    ).toEqual({
      command: "run",
      caseIds: ["a-one", "b-two"],
      model: "gemini-3.5-flash",
      delaySeconds: 60,
      resumeFile: undefined,
    });
  });

  it.each(["-1", "1.5", "abc", "601", ""])("rejects --delay %j", (delay) => {
    expect(parseEvalArgs(["--delay", delay])).toMatchObject({ command: "error" });
  });

  it("accepts --delay 0 and the maximum", () => {
    expect(parseEvalArgs(["--delay", "0"])).toMatchObject({ delaySeconds: 0 });
    expect(parseEvalArgs(["--delay", "600"])).toMatchObject({ delaySeconds: 600 });
  });

  it("rejects a bad model ID and unknown options", () => {
    expect(parseEvalArgs(["--model", "bad model!"])).toMatchObject({ command: "error" });
    expect(parseEvalArgs(["--nope"])).toMatchObject({ command: "error" });
    expect(parseEvalArgs(["--delay"])).toMatchObject({ command: "error" });
  });

  it("reads --resume with --delay (P2-19)", () => {
    expect(parseEvalArgs(["--resume", "evals/results/x.json", "--delay", "60"])).toEqual({
      command: "run",
      caseIds: [],
      model: undefined,
      delaySeconds: 60,
      resumeFile: "evals/results/x.json",
    });
  });

  it("rejects --resume with --case or --model: the run keeps its own", () => {
    expect(parseEvalArgs(["--resume", "x.json", "--case", "a"])).toMatchObject({
      command: "error",
    });
    expect(parseEvalArgs(["--resume", "x.json", "--model", "gemini-3.5-flash"])).toMatchObject({
      command: "error",
    });
  });

  it("--help", () => {
    expect(parseEvalArgs(["--help"])).toEqual({ command: "help" });
    expect(parseEvalArgs(["-h"])).toEqual({ command: "help" });
  });
});
