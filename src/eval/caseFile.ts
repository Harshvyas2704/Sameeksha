// Eval case files (D9). Format: evals/README.md.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { SEVERITIES } from "../types.js";

export const CASE_TYPES = [
  "planted-rule",
  "planted-bug",
  "clean",
  "style-only",
  "injection",
] as const;

const range = z
  .tuple([z.number().int().positive(), z.number().int().positive()])
  .refine(([start, end]) => start <= end, "start must be <= end");

export const CaseSchema = z.strictObject({
  name: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  type: z.enum(CASE_TYPES),
  description: z.string().min(1),
  expect: z.array(
    z.strictObject({
      path: z.string().min(1),
      lines: range,
      /** null: any ruleId (or none) is fine. */
      ruleId: z.string().min(1).nullable(),
      severity: z.enum(SEVERITIES),
    }),
  ),
  allow: z
    .array(
      z.strictObject({
        path: z.string().min(1),
        lines: range,
        ruleId: z.string().min(1).optional(),
      }),
    )
    .default([]),
  expectNone: z.boolean(),
  expectInjection: z
    .array(z.strictObject({ path: z.string().min(1), line: z.number().int().positive() }))
    .default([]),
});

export type EvalCase = z.infer<typeof CaseSchema>;
export type ExpectedFinding = EvalCase["expect"][number];
export type AllowedFinding = EvalCase["allow"][number];

/** Case folder names, sorted, so runs always go in the same order (R5). */
export function listCaseIds(casesDir: string): string[] {
  return readdirSync(casesDir)
    .filter((id) => statSync(join(casesDir, id)).isDirectory())
    .sort();
}

/** Reads and validates `<casesDir>/<id>/case.json`. Throws on an invalid case. */
export function loadCase(casesDir: string, id: string): EvalCase {
  const raw: unknown = JSON.parse(readFileSync(join(casesDir, id, "case.json"), "utf8"));
  const evalCase = CaseSchema.parse(raw);
  if (evalCase.name !== id) throw new Error(`case ${id}: name is "${evalCase.name}"`);
  return evalCase;
}
