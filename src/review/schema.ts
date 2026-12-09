// D4 schema v0: what the model must return, as zod (R3) and as JSON Schema for the
// provider's structured output. Field order matters: `quote` before `line`.
import { z } from "zod";
import { REVIEW_LIMITS as L } from "../config/defaults.js";
import { FIX_TYPES, LAYERS, SEVERITIES, type Comment, type ReviewResult } from "../types.js";

const positiveLine = z.number().int().positive();

/**
 * Models often number their own steps ("1. Change …"), and every renderer numbers them
 * again ("1. 1. Change …"). One leading "1.", "1)", "Step 1:" or bullet is removed.
 */
const STEP_PREFIX = /^(?:step\s*)?\d+\s*[.):](?:\s+|$)|^[-*•](?:\s+|$)/i;

export function stripStepPrefix(step: string): string {
  return step.replace(STEP_PREFIX, "").trim();
}

const fixStep = z
  .string()
  .trim()
  .transform(stripStepPrefix)
  .pipe(z.string().min(1).max(L.maxFixStepChars));

export const CommentSchema = z
  .object({
    path: z.string().min(1).max(L.maxPathChars),
    quote: z.string().max(L.maxQuoteChars),
    line: positiveLine,
    startLine: positiveLine.optional(),
    severity: z.enum(SEVERITIES),
    layer: z.enum(LAYERS),
    ruleId: z.string().min(1).max(L.maxRuleIdChars).nullable(),
    title: z.string().trim().min(1).max(L.maxTitleChars),
    body: z.string().trim().min(1).max(L.maxBodyChars),
    fixType: z.enum(FIX_TYPES),
    fixCode: z.string().max(L.maxFixCodeChars).optional(),
    fixSteps: z.array(fixStep).max(L.maxFixSteps).optional(),
  })
  .superRefine((comment, ctx) => {
    if (comment.fixType === "COMMIT" && !comment.fixCode) {
      ctx.addIssue({ code: "custom", path: ["fixCode"], message: "COMMIT needs fixCode" });
    }
    if (comment.fixType === "GUIDE" && (comment.fixSteps?.length ?? 0) === 0) {
      ctx.addIssue({ code: "custom", path: ["fixSteps"], message: "GUIDE needs fixSteps" });
    }
    if (comment.startLine !== undefined && comment.startLine > comment.line) {
      ctx.addIssue({ code: "custom", path: ["startLine"], message: "startLine after line" });
    }
  });

/** The envelope. Comments are validated one by one, so one bad comment does not sink the rest. */
const EnvelopeSchema = z.object({
  summary: z.string().max(L.maxSummaryChars),
  comments: z.array(z.unknown()),
});

/**
 * Why a comment was dropped. Keys are fixed names from our schema, never model text,
 * so they can go into a log line as numeric fields (S1).
 */
export const DROP_REASONS = [
  "notObject",
  "overLimit",
  "commitWithoutFix",
  "guideWithoutSteps",
  "startAfterLine",
  "badPath",
  "badQuote",
  "badLine",
  "badStartLine",
  "badSeverity",
  "badLayer",
  "badRuleId",
  "badTitle",
  "badBody",
  "badFixType",
  "badFixCode",
  "badFixSteps",
  "other",
] as const;
export type DropReason = (typeof DROP_REASONS)[number];

export type ValidationResult =
  | {
      ok: true;
      result: ReviewResult;
      droppedComments: number;
      /** Count per reason, only reasons that occurred. Sums to droppedComments. */
      dropReasons: Partial<Record<DropReason, number>>;
    }
  | { ok: false };

/**
 * Validates parsed model output (R3). An invalid envelope fails the whole response.
 * Each invalid comment is dropped and counted, never repaired by guessing. Comments past
 * `maxComments` are dropped too. `schemaVersion` is set here, not asked of the model.
 */
export function validateReview(raw: unknown): ValidationResult {
  const envelope = EnvelopeSchema.safeParse(raw);
  if (!envelope.success) return { ok: false };

  const comments: Comment[] = [];
  const dropReasons: Partial<Record<DropReason, number>> = {};
  let dropped = 0;
  envelope.data.comments.forEach((candidate, index) => {
    let reason: DropReason;
    if (index >= L.maxComments) {
      reason = "overLimit";
    } else {
      const parsed = CommentSchema.safeParse(candidate);
      if (parsed.success) {
        comments.push(withoutEmptyOptionals(parsed.data));
        return;
      }
      reason = dropReason(candidate, parsed.error.issues);
    }
    dropped++;
    dropReasons[reason] = (dropReasons[reason] ?? 0) + 1;
  });
  return {
    ok: true,
    result: { schemaVersion: 0, summary: envelope.data.summary.trim(), comments },
    droppedComments: dropped,
    dropReasons,
  };
}

const FIELD_REASONS: Readonly<Record<string, DropReason>> = {
  path: "badPath",
  quote: "badQuote",
  line: "badLine",
  startLine: "badStartLine",
  severity: "badSeverity",
  layer: "badLayer",
  ruleId: "badRuleId",
  title: "badTitle",
  body: "badBody",
  fixType: "badFixType",
  fixCode: "badFixCode",
  fixSteps: "badFixSteps",
};

/** The first problem decides the reason. Only our own field names are looked at. */
function dropReason(candidate: unknown, issues: readonly z.core.$ZodIssue[]): DropReason {
  if (typeof candidate !== "object" || candidate === null || Array.isArray(candidate)) {
    return "notObject";
  }
  const issue = issues[0];
  const field = issue?.path[0];
  if (issue?.code === "custom") {
    if (field === "fixCode") return "commitWithoutFix";
    if (field === "fixSteps") return "guideWithoutSteps";
    if (field === "startLine") return "startAfterLine";
  }
  return (typeof field === "string" ? FIELD_REASONS[field] : undefined) ?? "other";
}

/** Drops optional keys the model sent as undefined, so results compare and print cleanly. */
function withoutEmptyOptionals(comment: z.infer<typeof CommentSchema>): Comment {
  const { startLine, fixCode, fixSteps, ...required } = comment;
  return {
    ...required,
    ...(startLine !== undefined ? { startLine } : {}),
    ...(fixCode !== undefined ? { fixCode } : {}),
    ...(fixSteps !== undefined ? { fixSteps } : {}),
  };
}

const COMMENT_FIELDS = [
  "path",
  "quote",
  "line",
  "startLine",
  "severity",
  "layer",
  "ruleId",
  "title",
  "body",
  "fixType",
  "fixCode",
  "fixSteps",
] as const;

/**
 * The same shape as JSON Schema, for structured output. `propertyOrdering` makes the model
 * write `quote` before `line` (D4). Limits stay in zod: the model is not trusted to obey them.
 */
export const REVIEW_JSON_SCHEMA = {
  type: "object",
  properties: {
    summary: { type: "string" },
    comments: {
      type: "array",
      items: {
        type: "object",
        properties: {
          path: { type: "string" },
          quote: { type: "string", description: "Exact text of the + line, after 'L41 + '." },
          line: { type: "integer", description: "The number after L of a + line." },
          startLine: { type: "integer" },
          severity: { type: "string", enum: [...SEVERITIES] },
          layer: { type: "string", enum: [...LAYERS] },
          ruleId: { anyOf: [{ type: "string" }, { type: "null" }] },
          title: { type: "string" },
          body: { type: "string" },
          fixType: { type: "string", enum: [...FIX_TYPES] },
          fixCode: { type: "string" },
          fixSteps: { type: "array", items: { type: "string" } },
        },
        required: [
          "path",
          "quote",
          "line",
          "severity",
          "layer",
          "ruleId",
          "title",
          "body",
          "fixType",
        ],
        propertyOrdering: [...COMMENT_FIELDS],
      },
    },
  },
  required: ["summary", "comments"],
  // Comments first, so the summary is written after the review and can mention its findings.
  propertyOrdering: ["comments", "summary"],
} as const;
