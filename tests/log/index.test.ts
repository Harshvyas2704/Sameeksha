import { describe, expect, it, vi } from "vitest";
import {
  createLogger,
  LogShapeError,
  reduceError,
  stderrSink,
  type LogLevel,
} from "../../src/log/index.js";

// Invented snippets standing in for reviewed code and secrets (RULES G5).
const CODE_SNIPPET = 'await AsyncStorage.setItem("token", userToken);';
const SECRET = "sk-test-not-a-real-key-123";

function capture() {
  const lines: { level: LogLevel; line: string }[] = [];
  const logger = createLogger((level, line) => lines.push({ level, line }));
  return { logger, lines };
}

describe("log: allowed shapes", () => {
  it("writes event and numeric fields, keys sorted", () => {
    const { logger, lines } = capture();
    logger.info("batch.packed", { tokens: 18340, files: 7, batches: 2 });
    expect(lines).toEqual([
      { level: "info", line: "[sameeksha] INFO batch.packed batches=2 files=7 tokens=18340" },
    ]);
  });

  it("writes a warning with an error code", () => {
    const { logger, lines } = capture();
    logger.warn("ai.request", { attempt: 2, ms: 3000 }, "AI_TIMEOUT");
    expect(lines[0]?.line).toBe("[sameeksha] WARN ai.request code=AI_TIMEOUT attempt=2 ms=3000");
  });

  it("allows an event with no fields", () => {
    const { logger, lines } = capture();
    logger.info("review.start");
    expect(lines[0]?.line).toBe("[sameeksha] INFO review.start");
  });
});

describe("log: rejects content (S1)", () => {
  it("rejects a code string as a field value, at compile time and at runtime", () => {
    const { logger, lines } = capture();
    expect(() =>
      // @ts-expect-error: field values must be numbers
      logger.info("diff.read", { snippet: CODE_SNIPPET }),
    ).toThrow(LogShapeError);
    expect(lines).toEqual([]);
  });

  it("rejects a non-literal string as the event name, at compile time and at runtime", () => {
    const { logger, lines } = capture();
    const dynamicEvent: string = CODE_SNIPPET;
    expect(() =>
      // @ts-expect-error: event must be a string literal
      logger.info(dynamicEvent),
    ).toThrow(LogShapeError);
    expect(lines).toEqual([]);
  });

  it("rejects a non-literal string as the code", () => {
    const { logger } = capture();
    const dynamicCode: string = SECRET;
    expect(() =>
      // @ts-expect-error: code must be a string literal
      logger.warn("ai.request", {}, dynamicCode),
    ).toThrow(LogShapeError);
  });

  it("rejects malformed literals at runtime", () => {
    const { logger } = capture();
    expect(() => logger.info("has spaces in it")).toThrow(LogShapeError);
    expect(() => logger.info("ok.event", { "bad key": 1 })).toThrow(LogShapeError);
    expect(() => logger.warn("ok.event", {}, "lower_case")).toThrow(LogShapeError);
  });

  it("never echoes the rejected value in the thrown error", () => {
    const { logger } = capture();
    let message = "";
    try {
      logger.info("diff.read", { snippet: CODE_SNIPPET } as never);
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).not.toBe("");
    expect(message).not.toContain("AsyncStorage");
  });

  it("logs an error object as code and status only, never the message", () => {
    const { logger, lines } = capture();
    const cause = Object.assign(new Error(`failed on ${CODE_SNIPPET} with key ${SECRET}`), {
      status: 429,
    });
    logger.error("ai.request", cause, { attempt: 3 });
    expect(lines).toEqual([
      {
        level: "error",
        line: "[sameeksha] ERROR ai.request code=UNKNOWN_ERROR attempt=3 status=429",
      },
    ]);
  });
});

describe("reduceError", () => {
  it("keeps a valid code and HTTP status, drops everything else", () => {
    const cause = Object.assign(new Error(SECRET), { code: "ECONNRESET", statusCode: 503 });
    expect(reduceError(cause)).toEqual({ code: "ECONNRESET", status: 503 });
  });

  it("reads status from a nested response", () => {
    expect(reduceError({ response: { status: 500 } })).toEqual({
      code: "UNKNOWN_ERROR",
      status: 500,
    });
  });

  it("replaces a code that is not UPPER_SNAKE_CASE", () => {
    expect(reduceError({ code: CODE_SNIPPET })).toEqual({ code: "UNKNOWN_ERROR" });
  });

  it("ignores out-of-range or non-integer statuses", () => {
    expect(reduceError({ status: 42 })).toEqual({ code: "UNKNOWN_ERROR" });
    expect(reduceError({ status: 404.5 })).toEqual({ code: "UNKNOWN_ERROR" });
  });

  it("handles thrown non-objects", () => {
    expect(reduceError(SECRET)).toEqual({ code: "UNKNOWN_ERROR" });
    expect(reduceError(undefined)).toEqual({ code: "UNKNOWN_ERROR" });
    expect(reduceError(null)).toEqual({ code: "UNKNOWN_ERROR" });
  });
});

describe("stderrSink", () => {
  it("writes to stderr, not stdout", () => {
    const stderr = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    const stdout = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    stderrSink("info", "[sameeksha] INFO review.start");
    expect(stderr).toHaveBeenCalledWith("[sameeksha] INFO review.start\n");
    expect(stdout).not.toHaveBeenCalled();
    stderr.mockRestore();
    stdout.mockRestore();
  });
});
