// The only logging path in Sameeksha (RULES S1, D8).
// It accepts event names, numeric fields and error codes. Nothing else:
// no free text, so code, diffs, prompts or model output can never reach a log.
//
// Two layers of protection:
// 1. Types: event names and codes must be string *literals*, field values must be numbers.
//    Passing a `string` variable (e.g. a code snippet) is a compile error.
// 2. Runtime: every value is checked against a strict pattern. A bad value throws,
//    because it means a bug in Sameeksha, and the error never echoes the value.

export type LogLevel = "info" | "warn" | "error";

/** Numeric measurements only: counts, durations (ms), token estimates, HTTP statuses. */
export type LogFields = Readonly<Record<string, number>>;

/** Resolves to `never` for the wide `string` type, so only string literals are accepted. */
type Literal<T extends string> = string extends T ? never : T;

export type LogSink = (level: LogLevel, line: string) => void;

export interface Logger {
  info<E extends string>(event: Literal<E>, fields?: LogFields): void;
  warn<E extends string, C extends string = never>(
    event: Literal<E>,
    fields?: LogFields,
    code?: Literal<C>,
  ): void;
  /** Logs a caught error reduced to its code and HTTP status (see reduceError). */
  error<E extends string>(event: Literal<E>, cause: unknown, fields?: LogFields): void;
}

export interface ReducedError {
  code: string;
  status?: number;
}

export class LogShapeError extends Error {
  constructor(reason: string) {
    // Never include the rejected value: it may be the very content S1 protects.
    super(`log: ${reason}`);
    this.name = "LogShapeError";
  }
}

// "ai.request", "batch.split", "rules_loaded"
const EVENT_PATTERN = /^[a-z][a-z0-9]*(?:[._][a-z0-9]+)*$/;
// "fileCount", "ms", "tokens"
const FIELD_KEY_PATTERN = /^[a-z][a-zA-Z0-9]*$/;
// "AI_TIMEOUT", "ENOENT", "ERR_INVALID_ARG_TYPE"
const CODE_PATTERN = /^[A-Z][A-Z0-9_]*$/;

const MAX_EVENT_LENGTH = 64;
const MAX_KEY_LENGTH = 40;
const MAX_CODE_LENGTH = 48;
const MAX_FIELDS = 20;

const UNKNOWN_ERROR_CODE = "UNKNOWN_ERROR";
const LINE_PREFIX = "[sameeksha]";

function isValidCode(value: unknown): value is string {
  return typeof value === "string" && value.length <= MAX_CODE_LENGTH && CODE_PATTERN.test(value);
}

function isHttpStatus(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 100 && value <= 599;
}

/**
 * Reduces any thrown value to `{ code, status? }`. The message, stack and every
 * other property are dropped, because they can contain code or secrets.
 */
export function reduceError(cause: unknown): ReducedError {
  if (typeof cause !== "object" || cause === null) {
    return { code: UNKNOWN_ERROR_CODE };
  }
  const source = cause as {
    code?: unknown;
    status?: unknown;
    statusCode?: unknown;
    response?: { status?: unknown };
  };
  const code = isValidCode(source.code) ? source.code : UNKNOWN_ERROR_CODE;
  const status = [source.status, source.statusCode, source.response?.status].find(isHttpStatus);
  return status === undefined ? { code } : { code, status };
}

function validateEvent(event: unknown): string {
  if (typeof event !== "string" || event.length > MAX_EVENT_LENGTH || !EVENT_PATTERN.test(event)) {
    throw new LogShapeError("event name must be a short dotted/snake_case identifier");
  }
  return event;
}

function validateFields(fields: unknown): [string, number][] {
  if (fields === undefined) return [];
  if (typeof fields !== "object" || fields === null || Array.isArray(fields)) {
    throw new LogShapeError("fields must be a plain object of numbers");
  }
  const entries = Object.entries(fields);
  if (entries.length > MAX_FIELDS) {
    throw new LogShapeError(`at most ${MAX_FIELDS} fields allowed`);
  }
  return entries.map(([key, value], index) => {
    if (key.length > MAX_KEY_LENGTH || !FIELD_KEY_PATTERN.test(key)) {
      throw new LogShapeError(`field #${index + 1} has an invalid key`);
    }
    if (typeof value !== "number") {
      throw new LogShapeError(`field "${key}" must be a number`);
    }
    return [key, value];
  });
}

function validateCode(code: unknown): string | undefined {
  if (code === undefined) return undefined;
  if (!isValidCode(code)) {
    throw new LogShapeError("code must be UPPER_SNAKE_CASE");
  }
  return code;
}

/** `[sameeksha] WARN ai.request code=AI_TIMEOUT attempt=2 ms=3000`, keys sorted (R5). */
function formatLine(
  level: LogLevel,
  event: string,
  code: string | undefined,
  entries: [string, number][],
): string {
  const parts = [LINE_PREFIX, level.toUpperCase(), event];
  if (code !== undefined) parts.push(`code=${code}`);
  const sorted = [...entries].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  for (const [key, value] of sorted) parts.push(`${key}=${String(value)}`);
  return parts.join(" ");
}

/** Writes to stderr so stdout stays clean for `--json` output. */
export const stderrSink: LogSink = (_level, line) => {
  process.stderr.write(`${line}\n`);
};

export function createLogger(sink: LogSink = stderrSink): Logger {
  // Validate everything before writing anything, so a bad call writes no partial line.
  const emit = (level: LogLevel, event: unknown, fields: unknown, code: unknown): void => {
    const validEvent = validateEvent(event);
    const entries = validateFields(fields);
    const validCode = validateCode(code);
    sink(level, formatLine(level, validEvent, validCode, entries));
  };

  return {
    info: (event, fields) => emit("info", event, fields, undefined),
    warn: (event, fields, code) => emit("warn", event, fields, code),
    error: (event, cause, fields) => {
      const { code, status } = reduceError(cause);
      const withStatus = status === undefined ? fields : { ...fields, status };
      emit("error", event, withStatus, code);
    },
  };
}

/** Default logger for app code. Tests use createLogger with a capturing sink. */
export const log: Logger = createLogger();
