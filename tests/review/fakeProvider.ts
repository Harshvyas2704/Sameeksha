import { ProviderError, type ProviderErrorCode } from "../../src/providers/errors.js";
import type { Comment, Prompt, ProviderReview, ReviewProvider } from "../../src/types.js";

/** A ReviewProvider that returns canned results (RULES T3: never the real API). */
export class FakeProvider implements ReviewProvider {
  readonly name = "fake";
  readonly prompts: Prompt[] = [];
  constructor(private readonly answers: (Comment[] | ProviderErrorCode)[] = []) {}

  review(prompt: Prompt): Promise<ProviderReview> {
    this.prompts.push(prompt);
    const answer = this.answers.shift() ?? [];
    if (typeof answer === "string")
      return Promise.reject(new ProviderError(answer, "fake failure"));
    return Promise.resolve({
      result: {
        schemaVersion: 0,
        summary: `Batch ${this.prompts.length} summary.`,
        comments: answer,
      },
      droppedComments: 1,
      inputTokens: 100,
      outputTokens: 10,
    });
  }
}
