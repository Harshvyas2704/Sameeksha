import { parseDocument } from "yaml";
import type { z } from "zod";
import { readFileAtRef } from "../git/show.js";
import { log } from "../log/index.js";
import { LAYERS } from "../types.js";
import { CONFIG_PATH, DEFAULT_CONFIG } from "./defaults.js";
import { RepoPathSchema, UserConfigSchema, type Config, type UserConfig } from "./schema.js";

export class ConfigError extends Error {
  readonly code = "CONFIG_INVALID";
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

function formatIssues(issues: z.core.$ZodIssue[]): string {
  return issues
    .map((issue) => {
      const where = issue.path.length > 0 ? issue.path.join(".") : "(root)";
      return `  - ${where}: ${issue.message}`;
    })
    .join("\n");
}

/** Copies only the keys the user actually set, so `undefined` never overwrites a default. */
function mergeDefined<T extends object>(
  defaults: T,
  overrides: { [K in keyof T]?: T[K] | undefined } | undefined,
): T {
  const merged = { ...defaults };
  for (const key of Object.keys(overrides ?? {}) as (keyof T)[]) {
    const value = overrides?.[key];
    if (value !== undefined) merged[key] = value;
  }
  return merged;
}

/** Merges the repo's values over the defaults. Lists replace, objects merge per key. */
export function resolveConfig(user: UserConfig): Config {
  const dataPolicy = user.dataPolicy ?? DEFAULT_CONFIG.dataPolicy;
  const requestedDebug = user.debugPrompts ?? DEFAULT_CONFIG.debugPrompts;
  // S9: debugPrompts is honored only for internal repos, whatever the file says.
  const debugPrompts = requestedDebug && dataPolicy === "internal";
  if (requestedDebug && !debugPrompts) {
    log.warn("config.debug_prompts_ignored", {}, "DEBUG_PROMPTS_REQUIRES_INTERNAL");
  }

  const layers = { ...DEFAULT_CONFIG.layers };
  for (const layer of LAYERS) {
    const override = user.layers?.[layer];
    if (override) layers[layer] = { add: [...override.add] };
  }

  return {
    model: user.model ?? DEFAULT_CONFIG.model,
    dataPolicy,
    rulesFile: user.rulesFile ?? DEFAULT_CONFIG.rulesFile,
    ignore: user.ignore ? [...user.ignore] : [...DEFAULT_CONFIG.ignore],
    layers,
    limits: mergeDefined(DEFAULT_CONFIG.limits, user.limits),
    verifier: user.verifier ?? DEFAULT_CONFIG.verifier,
    debugPrompts,
  };
}

/** Parses YAML text into a resolved config. Empty text means all defaults. */
export function parseConfig(yamlText: string, sourceName = CONFIG_PATH): Config {
  const doc = parseDocument(yamlText);
  const firstError = doc.errors[0];
  if (firstError) {
    const line = firstError.linePos?.[0].line;
    const where = line === undefined ? sourceName : `${sourceName}:${line}`;
    throw new ConfigError(`${where}: invalid YAML (${firstError.code})`);
  }

  const raw: unknown = doc.toJS();
  // An empty file (or one with only comments) parses to null.
  const result = UserConfigSchema.safeParse(raw ?? {});
  if (!result.success) {
    throw new ConfigError(`${sourceName} is invalid:\n${formatIssues(result.error.issues)}`);
  }
  return resolveConfig(result.data);
}

export interface LoadConfigOptions {
  repoDir: string;
  /** The base ref (S3). Never the PR head. */
  baseRef: string;
  path?: string;
}

/** Reads the config from the base ref. A missing file means all defaults. */
export async function loadConfig({
  repoDir,
  baseRef,
  path = CONFIG_PATH,
}: LoadConfigOptions): Promise<Config> {
  const pathCheck = RepoPathSchema.safeParse(path);
  if (!pathCheck.success) {
    throw new ConfigError(`Config path is invalid: ${pathCheck.error.issues[0]?.message ?? ""}`);
  }
  const yamlText = await readFileAtRef(repoDir, baseRef, path);
  if (yamlText === null) {
    log.info("config.defaults_used");
    return resolveConfig({});
  }
  return parseConfig(yamlText, path);
}
