import { z } from "zod";
import { DATA_POLICIES, LAYERS, type DataPolicy, type Layer } from "../types.js";

/** Fully resolved config: defaults merged with the repo's file. */
export interface Config {
  model: string;
  dataPolicy: DataPolicy;
  rulesFile: string;
  ignore: string[];
  layers: Record<Layer, { add: string[] }>;
  limits: {
    tokenBudget: number;
    maxBatches: number;
    maxWarningsInline: number;
    maxBlockersInline: number;
    ruleFilterThreshold: number;
    maxReviewsPerPrPerDay: number;
  };
  verifier: boolean;
  /** Effective value: always false unless dataPolicy is "internal" (S9). */
  debugPrompts: boolean;
}

// The model ID ends up in the Gemini request path, so allow ID characters only.
const MODEL_ID = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

/** A Gemini model ID. Shared by the config file and the CLI `--model` flag. */
export const ModelIdSchema = z
  .string()
  .max(100)
  .regex(MODEL_ID, "must be a model ID like gemini-flash-latest");

/** A repo-relative path: no absolute paths, no `..`, no option-like leading dash. */
export const RepoPathSchema = z
  .string()
  .min(1)
  .max(200)
  .refine(
    (path) =>
      !path.startsWith("/") &&
      !path.startsWith("-") &&
      !path.includes("\\") &&
      !path.split("/").includes(".."),
    { message: "must be a relative path inside the repo, without '..'" },
  );

const positiveInt = z.number().int().positive();
const keyword = z.string().min(1).max(100);

const LayerOverrideSchema = z.strictObject({ add: z.array(keyword).max(100) });

// Strict objects: an unknown key (e.g. a typo like `tokenbudget`) is an error, not silently ignored.
export const UserConfigSchema = z.strictObject({
  model: ModelIdSchema.optional(),
  dataPolicy: z.enum(DATA_POLICIES).optional(),
  rulesFile: RepoPathSchema.optional(),
  ignore: z.array(z.string().min(1).max(200)).max(200).optional(),
  layers: z.partialRecord(z.enum(LAYERS), LayerOverrideSchema).optional(),
  limits: z
    .strictObject({
      tokenBudget: positiveInt.optional(),
      maxBatches: positiveInt.optional(),
      maxWarningsInline: z.number().int().nonnegative().optional(),
      maxBlockersInline: positiveInt.optional(),
      ruleFilterThreshold: positiveInt.optional(),
      maxReviewsPerPrPerDay: positiveInt.optional(),
    })
    .optional(),
  verifier: z.boolean().optional(),
  debugPrompts: z.boolean().optional(),
});

export type UserConfig = z.infer<typeof UserConfigSchema>;
