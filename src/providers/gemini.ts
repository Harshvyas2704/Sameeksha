// Gemini provider (D1). The only file that imports the AI SDK (RULES A1).
import { ApiError, GoogleGenAI, type GenerateContentResponse } from "@google/genai";
import { AI_LIMITS, GEMINI_API_VERSION } from "../config/defaults.js";
import { log } from "../log/index.js";
import { REVIEW_JSON_SCHEMA, validateReview } from "../review/schema.js";
import type { Prompt, ProviderReview, ReviewProvider } from "../types.js";
import { ProviderError } from "./errors.js";

export const API_KEY_ENV = "GEMINI_API_KEY";

/** The one SDK call we use, so tests can pass a fake (RULES T3: never the real API). */
export interface GeminiClient {
  models: { generateContent: GoogleGenAI["models"]["generateContent"] };
}

export interface GeminiProviderOptions {
  model: string;
  client: GeminiClient;
  /** Waits between retries. Tests pass a no-op. */
  sleep?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

/**
 * Builds the provider from the environment. Throws AI_NO_KEY when the key is missing, so the
 * caller can print a skip message and exit 0. The SDK sends the key in the
 * `x-goog-api-key` header, never in the URL (S6).
 */
export function createGeminiProvider(
  model: string,
  env: Readonly<Record<string, string | undefined>> = process.env,
): GeminiProvider {
  const apiKey = env[API_KEY_ENV]?.trim();
  if (!apiKey) throw new ProviderError("AI_NO_KEY", `${API_KEY_ENV} is not set`);
  return new GeminiProvider({ model, client: createGeminiClient(apiKey) });
}

/**
 * The SDK client with our HTTP options. `fetch` is only for tests (RULES T3).
 * No SDK retries (retryOptions unset): R4 retries are ours, so they are counted and capped.
 */
export function createGeminiClient(apiKey: string, fetch?: typeof globalThis.fetch): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      timeout: AI_LIMITS.timeoutMs,
      apiVersion: GEMINI_API_VERSION,
      ...(fetch ? { fetch } : {}),
    },
  });
}

export class GeminiProvider implements ReviewProvider {
  readonly name = "gemini";
  private readonly model: string;
  private readonly client: GeminiClient;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(options: GeminiProviderOptions) {
    this.model = options.model;
    this.client = options.client;
    this.sleep = options.sleep ?? defaultSleep;
  }

  async review(prompt: Prompt): Promise<ProviderReview> {
    const response = await this.generateWithRetry(prompt);
    const text = responseText(response);
    if (!text) throw new ProviderError("AI_EMPTY_RESPONSE", "Empty model response");

    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new ProviderError("AI_BAD_JSON", "Model response is not JSON");
    }
    const validated = validateReview(parsed);
    if (!validated.ok)
      throw new ProviderError("AI_BAD_JSON", "Model response does not match the schema");

    if (validated.droppedComments > 0) {
      // Which schema rule each dropped comment broke, as counts (S1: no model text).
      log.warn("ai.comments_dropped", validated.dropReasons, "AI_COMMENTS_DROPPED");
    }

    const usage = response.usageMetadata;
    const review: ProviderReview = {
      result: validated.result,
      droppedComments: validated.droppedComments,
      inputTokens: usage?.promptTokenCount ?? null,
      outputTokens: usage?.candidatesTokenCount ?? null,
    };
    log.info("ai.review", {
      comments: review.result.comments.length,
      dropped: review.droppedComments,
      inputTokens: review.inputTokens ?? -1,
      outputTokens: review.outputTokens ?? -1,
    });
    return review;
  }

  /** R4: one try plus at most 2 retries, exponential backoff, only on 429 / 5xx. */
  private async generateWithRetry(prompt: Prompt): Promise<GenerateContentResponse> {
    for (let attempt = 0; ; attempt++) {
      const started = Date.now();
      // A request can take up to timeoutMs: say so first, so a long wait does not look stuck.
      log.info("ai.waiting", {
        attempt: attempt + 1,
        timeoutSeconds: AI_LIMITS.timeoutMs / 1000,
      });
      try {
        const response = await this.client.models.generateContent({
          model: this.model,
          contents: [{ role: "user", parts: [{ text: prompt.user }] }],
          config: {
            systemInstruction: prompt.system,
            responseMimeType: "application/json",
            responseJsonSchema: REVIEW_JSON_SCHEMA,
            // R5: as repeatable as the model allows.
            temperature: 0,
          },
        });
        log.info("ai.request", { attempt: attempt + 1, ms: Date.now() - started });
        return response;
      } catch (error) {
        const failure = classify(error);
        log.warn(
          "ai.request_failed",
          { attempt: attempt + 1, ms: Date.now() - started, status: failure.status ?? 0 },
          "AI_REQUEST_FAILED",
        );
        const retryable = failure.code === "AI_RATE_LIMITED" || failure.code === "AI_UNAVAILABLE";
        if (!retryable || attempt >= AI_LIMITS.maxRetries) throw failure;
        await this.sleep(AI_LIMITS.baseDelayMs * 2 ** attempt);
      }
    }
  }
}

/**
 * Text of the first candidate, skipping "thought" parts. Read by hand instead of
 * `response.text`, which can print SDK warnings.
 */
function responseText(response: GenerateContentResponse): string {
  const parts = response.candidates?.[0]?.content?.parts ?? [];
  return parts
    .filter((part) => !part.thought && typeof part.text === "string")
    .map((part) => part.text)
    .join("")
    .trim();
}

/** Maps any SDK or network error to a ProviderError. The raw error is dropped: it can quote the request. */
function classify(error: unknown): ProviderError {
  if (error instanceof ProviderError) return error;
  if (error instanceof ApiError) {
    const status = error.status;
    if (status === 429) return new ProviderError("AI_RATE_LIMITED", "Rate limited", status);
    if (status >= 500) return new ProviderError("AI_UNAVAILABLE", "Server error", status);
    if (status === 401 || status === 403)
      return new ProviderError("AI_AUTH", "Key rejected", status);
    return new ProviderError("AI_BAD_REQUEST", "Request rejected", status);
  }
  const name = error instanceof Error ? error.name : "";
  if (name === "AbortError" || name === "TimeoutError") {
    return new ProviderError("AI_TIMEOUT", "Request timed out");
  }
  return new ProviderError("AI_NETWORK", "Request failed");
}
