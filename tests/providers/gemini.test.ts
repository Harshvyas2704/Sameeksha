import { ApiError, type GenerateContentResponse } from "@google/genai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createGeminiClient,
  createGeminiProvider,
  GeminiProvider,
  ProviderError,
  type GeminiClient,
} from "../../src/providers/index.js";
import type { Prompt } from "../../src/types.js";

const prompt: Prompt = { system: "SYSTEM_TEXT_MARKER", user: "USER_CODE_MARKER", nonce: "n" };

const okBody = {
  summary: "Adds a save call.",
  comments: [
    {
      path: "src/a.ts",
      quote: "save();",
      line: 3,
      severity: "WARNING",
      layer: "GENERAL",
      ruleId: null,
      title: "Unawaited promise",
      body: "save() returns a promise that is never awaited.",
      fixType: "NONE",
    },
    { path: "src/a.ts", line: "bad" },
  ],
};

function response(text: string, thought?: string): GenerateContentResponse {
  const parts = [...(thought ? [{ text: thought, thought: true }] : []), { text }];
  return {
    candidates: [{ content: { role: "model", parts } }],
    usageMetadata: { promptTokenCount: 1200, candidatesTokenCount: 80 },
  } as unknown as GenerateContentResponse;
}

const apiError = (status: number) => new ApiError({ message: `status ${status}`, status });

function fakeClient(...results: (GenerateContentResponse | Error)[]) {
  const generateContent = vi.fn((_request: unknown) => {
    const next = results.shift();
    if (!next) throw new Error("no more fake results");
    return next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
  });
  const client = { models: { generateContent } } as unknown as GeminiClient;
  return { client, generateContent };
}

let stderr: string[] = [];
beforeEach(() => {
  stderr = [];
  vi.spyOn(process.stderr, "write").mockImplementation((chunk) => {
    stderr.push(String(chunk));
    return true;
  });
});
afterEach(() => vi.restoreAllMocks());

const provider = (client: GeminiClient, sleep = vi.fn(() => Promise.resolve())) => ({
  instance: new GeminiProvider({ model: "gemini-test", client, sleep }),
  sleep,
});

describe("GeminiProvider.review", () => {
  it("sends system + user with structured JSON output, returns the validated result", async () => {
    const { client, generateContent } = fakeClient(response(JSON.stringify(okBody), "thinking..."));
    const review = await provider(client).instance.review(prompt);

    expect(review.result.summary).toBe("Adds a save call.");
    expect(review.result.comments).toHaveLength(1);
    expect(review.droppedComments).toBe(1);
    expect(review).toMatchObject({ inputTokens: 1200, outputTokens: 80 });

    const request = generateContent.mock.calls[0]?.[0] as {
      model: string;
      contents: unknown;
      config: Record<string, unknown> & { responseJsonSchema: { propertyOrdering: string[] } };
    };
    expect(request.model).toBe("gemini-test");
    expect(request.contents).toEqual([{ role: "user", parts: [{ text: "USER_CODE_MARKER" }] }]);
    expect(request.config).toMatchObject({
      systemInstruction: "SYSTEM_TEXT_MARKER",
      responseMimeType: "application/json",
      temperature: 0,
    });
    expect(request.config.responseJsonSchema.propertyOrdering).toEqual(["comments", "summary"]);
  });

  it("retries 429 with backoff, then succeeds", async () => {
    const { client, generateContent } = fakeClient(apiError(429), response(JSON.stringify(okBody)));
    const { instance, sleep } = provider(client);
    await expect(instance.review(prompt)).resolves.toBeDefined();
    expect(generateContent).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledWith(2000);
  });

  it("gives up after 2 retries on 429 / 5xx (R4)", async () => {
    const limited = fakeClient(apiError(429), apiError(429), apiError(429));
    const run = provider(limited.client);
    await expect(run.instance.review(prompt)).rejects.toMatchObject({
      code: "AI_RATE_LIMITED",
      status: 429,
    });
    expect(limited.generateContent).toHaveBeenCalledTimes(3);
    expect(run.sleep.mock.calls).toEqual([[2000], [4000]]);
    // A "waiting" line before every attempt, so a slow model does not look stuck.
    const waiting = stderr.filter((line) => line.includes("ai.waiting"));
    expect(waiting).toHaveLength(3);
    expect(waiting[2]).toContain("attempt=3");
    expect(waiting[2]).toContain("timeoutSeconds=120");

    const down = fakeClient(apiError(503), apiError(500), apiError(502));
    await expect(provider(down.client).instance.review(prompt)).rejects.toMatchObject({
      code: "AI_UNAVAILABLE",
    });
  });

  it.each([
    [apiError(400), "AI_BAD_REQUEST"],
    [apiError(404), "AI_BAD_REQUEST"],
    [apiError(401), "AI_AUTH"],
    [apiError(403), "AI_AUTH"],
    [Object.assign(new Error("aborted"), { name: "AbortError" }), "AI_TIMEOUT"],
    [new TypeError("fetch failed"), "AI_NETWORK"],
  ])("does not retry %s → %s", async (error, code) => {
    const { client, generateContent } = fakeClient(error);
    await expect(provider(client).instance.review(prompt)).rejects.toMatchObject({ code });
    expect(generateContent).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["not json at all", "AI_BAD_JSON"],
    [JSON.stringify({ comments: [] }), "AI_BAD_JSON"],
    ["", "AI_EMPTY_RESPONSE"],
  ])("bad output %j → %s", async (text, code) => {
    const { client } = fakeClient(response(text));
    await expect(provider(client).instance.review(prompt)).rejects.toMatchObject({ code });
  });

  it("logs numbers only: never the prompt or the model output (S1)", async () => {
    const { client } = fakeClient(response(JSON.stringify(okBody)));
    await provider(client).instance.review(prompt);
    const logs = stderr.join("");
    expect(logs).toContain("ai.review");
    // okBody's second comment has no quote: logged as a reason count, never as its text.
    expect(logs).toContain("WARN ai.comments_dropped code=AI_COMMENTS_DROPPED badQuote=1");
    for (const secret of ["SYSTEM_TEXT_MARKER", "USER_CODE_MARKER", "Unawaited", "save()"]) {
      expect(logs).not.toContain(secret);
    }
  });
});

describe("createGeminiProvider", () => {
  it("missing or blank key → AI_NO_KEY", () => {
    expect(() => createGeminiProvider("m", {})).toThrow(ProviderError);
    expect(() => createGeminiProvider("m", { GEMINI_API_KEY: "  " })).toThrow(
      expect.objectContaining({ code: "AI_NO_KEY" }),
    );
  });

  it("creates a provider when the key is set (no request is made)", () => {
    expect(createGeminiProvider("m", { GEMINI_API_KEY: "k" }).name).toBe("gemini");
  });
});

describe("S6: the key goes in a header, never in the URL or logs", () => {
  const KEY = "AIzaTEST-secret-key-123";

  function sdkWith(status: number, body: unknown) {
    const requests: { url: string; headers: Headers }[] = [];
    const fetch = vi.fn((url: string | URL | Request, init?: RequestInit) => {
      requests.push({
        url: url instanceof Request ? url.url : url.toString(),
        headers: new Headers(init?.headers),
      });
      return Promise.resolve(
        new Response(JSON.stringify(body), {
          status,
          headers: { "content-type": "application/json" },
        }),
      );
    });
    // Our own client factory, so these tests also cover the HTTP options we really send.
    const client = createGeminiClient(KEY, fetch);
    return { client, requests };
  }

  it("calls the v1beta API, which serves the -latest model aliases (v1 returns 404)", async () => {
    const { client, requests } = sdkWith(200, {
      candidates: [{ content: { role: "model", parts: [{ text: JSON.stringify(okBody) }] } }],
    });
    await new GeminiProvider({ model: "gemini-flash-latest", client }).review(prompt);
    expect(requests[0]?.url).toContain("/v1beta/models/gemini-flash-latest:generateContent");
  });

  it("real SDK request: key only in x-goog-api-key", async () => {
    const { client, requests } = sdkWith(200, {
      candidates: [{ content: { role: "model", parts: [{ text: JSON.stringify(okBody) }] } }],
    });
    await new GeminiProvider({ model: "gemini-test", client }).review(prompt);
    expect(requests).toHaveLength(1);
    expect(requests[0]?.url).not.toContain(KEY);
    expect(requests[0]?.url).not.toMatch(/[?&]key=/);
    expect(requests[0]?.headers.get("x-goog-api-key")).toBe(KEY);
    expect(stderr.join("")).not.toContain(KEY);
  });

  it("errors carry no key, and the SDK's 429 is classified", async () => {
    const { client } = sdkWith(429, { error: { code: 429, message: "quota" } });
    const failure = await new GeminiProvider({ model: "m", client, sleep: () => Promise.resolve() })
      .review(prompt)
      .catch((error: unknown) => error);
    expect(failure).toMatchObject({ code: "AI_RATE_LIMITED" });
    expect(String((failure as Error).message)).not.toContain(KEY);
    expect(stderr.join("")).not.toContain(KEY);
  });
});
