// Pure parser and validator for `ai-rules.md` (D6, RULES A4). No git or disk access here.
import { LAYER_PREFIX, LAYERS, RULE_STATUSES, SEVERITIES, type Rule } from "../types.js";

export class RulesError extends Error {
  readonly code = "RULES_INVALID";
  constructor(message: string) {
    super(message);
    this.name = "RulesError";
  }
}

interface Problem {
  line: number;
  message: string;
}

const FIELD_NAMES = ["layer", "severity", "detect", "status"] as const;
type FieldName = (typeof FIELD_NAMES)[number];

// "## SEC-02: Store tokens in secure storage"
const HEADING = /^##(?!#)\s*(.*?)\s*$/;
const RULE_HEADING = /^([A-Z]+)-(\d+):\s*(\S.*)$/;
// "- layer: SECURITY"
const FIELD_LINE = /^-\s+([A-Za-z]+):\s*(.*?)\s*$/;
const FENCE = /^\s*(```|~~~)/;

interface DraftRule {
  heading: string;
  line: number;
  fields: Map<FieldName, { value: string; line: number }>;
  bodyLines: string[];
}

/**
 * Parses and validates the rules file. Every problem is reported at once, each with its
 * line number, so a tech lead can fix the file in one go. Throws RulesError if any are found.
 * Retired rules are returned too: their IDs stay reserved (D6).
 */
export function parseRules(markdown: string, sourceName = "ai-rules.md"): Rule[] {
  const problems: Problem[] = [];
  const drafts = splitIntoRules(visibleLines(markdown), problems);
  const rules: Rule[] = [];
  for (const draft of drafts) {
    const rule = validateRule(draft, problems);
    if (rule) rules.push(rule);
  }
  checkUniqueIds(rules, problems);

  if (problems.length > 0) {
    const list = problems
      .sort((a, b) => a.line - b.line)
      .map((problem) => `  - line ${problem.line}: ${problem.message}`)
      .join("\n");
    throw new RulesError(`${sourceName} is invalid:\n${list}`);
  }
  return rules;
}

/** Rules that are sent to the model. */
export function activeRules(rules: readonly Rule[]): Rule[] {
  return rules.filter((rule) => rule.status === "active");
}

/**
 * The file's lines with HTML comments blanked out, outside code fences. The line count
 * stays the same, so line numbers in errors match the file. The template keeps its format
 * help in a comment, and that example heading must not be parsed as a rule.
 */
function visibleLines(markdown: string): { text: string; inFence: boolean }[] {
  const result: { text: string; inFence: boolean }[] = [];
  let inComment = false;
  let inFence = false;

  for (const rawLine of markdown.split(/\r?\n/)) {
    if (!inComment && FENCE.test(rawLine)) {
      inFence = !inFence;
      result.push({ text: rawLine, inFence: true });
      continue;
    }
    if (inFence) {
      result.push({ text: rawLine, inFence: true });
      continue;
    }

    let visible = "";
    let rest = rawLine;
    while (rest.length > 0) {
      if (inComment) {
        const end = rest.indexOf("-->");
        if (end === -1) {
          rest = "";
        } else {
          inComment = false;
          rest = rest.slice(end + 3);
        }
      } else {
        const start = rest.indexOf("<!--");
        if (start === -1) {
          visible += rest;
          rest = "";
        } else {
          visible += rest.slice(0, start);
          inComment = true;
          rest = rest.slice(start + 4);
        }
      }
    }
    result.push({ text: visible, inFence: false });
  }
  return result;
}

function splitIntoRules(
  lines: { text: string; inFence: boolean }[],
  problems: Problem[],
): DraftRule[] {
  const drafts: DraftRule[] = [];
  let current: DraftRule | undefined;
  // Fields are the list items right after the heading. The first other line starts the body,
  // so a later "- note: ..." bullet is part of the explanation, not a field.
  let inFieldBlock = false;

  lines.forEach(({ text, inFence }, index) => {
    const lineNumber = index + 1;
    const heading = inFence ? null : HEADING.exec(text);
    if (heading) {
      current = { heading: heading[1] ?? "", line: lineNumber, fields: new Map(), bodyLines: [] };
      drafts.push(current);
      inFieldBlock = true;
      return;
    }
    // Anything before the first rule (the `# AI Review Rules` title, intro text) is ignored.
    if (!current) return;

    if (inFieldBlock && !inFence) {
      if (text.trim() === "") return;
      const field = FIELD_LINE.exec(text);
      if (field) {
        addField(current, field[1] ?? "", field[2] ?? "", lineNumber, problems);
        return;
      }
      inFieldBlock = false;
    }
    current.bodyLines.push(text);
  });
  return drafts;
}

function addField(
  draft: DraftRule,
  name: string,
  value: string,
  line: number,
  problems: Problem[],
): void {
  if (!isFieldName(name)) {
    problems.push({
      line,
      message: `unknown field "${name}" (expected one of: ${FIELD_NAMES.join(", ")})`,
    });
    return;
  }
  if (draft.fields.has(name)) {
    problems.push({ line, message: `field "${name}" is set twice` });
    return;
  }
  draft.fields.set(name, { value, line });
}

function validateRule(draft: DraftRule, problems: Problem[]): Rule | null {
  const match = RULE_HEADING.exec(draft.heading);
  if (!match) {
    problems.push({
      line: draft.line,
      message: 'every "##" heading must be a rule like "## SEC-01: Short title"',
    });
    return null;
  }
  const [, prefix = "", number = "", title = ""] = match;
  const id = `${prefix}-${number}`;
  const before = problems.length;

  const layer = requireEnum(draft, "layer", LAYERS, problems);
  const severity = requireEnum(draft, "severity", SEVERITIES, problems);
  const status = optionalEnum(draft, "status", RULE_STATUSES, "active", problems);

  if (layer && LAYER_PREFIX[layer] !== prefix) {
    problems.push({
      line: draft.line,
      message: `${id}: layer ${layer} needs the ID prefix ${LAYER_PREFIX[layer]}-`,
    });
  }
  if (!layer && !Object.values(LAYER_PREFIX).includes(prefix)) {
    problems.push({
      line: draft.line,
      message: `${id}: unknown ID prefix (expected one of: ${Object.values(LAYER_PREFIX).join(", ")})`,
    });
  }

  const body = trimBlankLines(draft.bodyLines);
  if (body === "") {
    problems.push({ line: draft.line, message: `${id}: add a sentence explaining the rule` });
  }

  if (problems.length > before || !layer || !severity || !status) return null;
  return {
    id,
    title: title.trim(),
    layer,
    severity,
    detect: parseDetect(draft.fields.get("detect")?.value ?? ""),
    status,
    body,
    line: draft.line,
  };
}

function requireEnum<T extends string>(
  draft: DraftRule,
  name: FieldName,
  allowed: readonly T[],
  problems: Problem[],
): T | null {
  const field = draft.fields.get(name);
  if (!field) {
    problems.push({ line: draft.line, message: `missing field "${name}"` });
    return null;
  }
  return checkEnum(field, name, allowed, problems);
}

function optionalEnum<T extends string>(
  draft: DraftRule,
  name: FieldName,
  allowed: readonly T[],
  fallback: T,
  problems: Problem[],
): T | null {
  const field = draft.fields.get(name);
  return field ? checkEnum(field, name, allowed, problems) : fallback;
}

function checkEnum<T extends string>(
  field: { value: string; line: number },
  name: FieldName,
  allowed: readonly T[],
  problems: Problem[],
): T | null {
  const value = allowed.find((option) => option === field.value);
  if (value === undefined) {
    problems.push({
      line: field.line,
      message: `${name} must be one of: ${allowed.join(", ")}`,
    });
    return null;
  }
  return value;
}

/** D6: IDs are unique and never reused. SEC-1 and SEC-01 count as the same ID. */
function checkUniqueIds(rules: readonly Rule[], problems: Problem[]): void {
  const seen = new Map<string, Rule>();
  for (const rule of rules) {
    const [prefix, number] = rule.id.split("-");
    const key = `${prefix}-${Number(number)}`;
    const first = seen.get(key);
    if (first) {
      problems.push({
        line: rule.line,
        message: `${rule.id}: ID already used on line ${first.line}${first.status === "retired" ? " (retired IDs stay reserved)" : ""}`,
      });
    } else {
      seen.set(key, rule);
    }
  }
}

function parseDetect(value: string): string[] {
  return value
    .split(",")
    .map((keyword) => keyword.trim())
    .filter((keyword) => keyword !== "");
}

function trimBlankLines(lines: readonly string[]): string {
  const start = lines.findIndex((line) => line.trim() !== "");
  if (start === -1) return "";
  let end = lines.length - 1;
  while (lines[end]?.trim() === "") end--;
  return lines
    .slice(start, end + 1)
    .map((line) => line.trimEnd())
    .join("\n");
}

function isFieldName(name: string): name is FieldName {
  return (FIELD_NAMES as readonly string[]).includes(name);
}
