# Phase 1: Local CLI · Decisions

Small decisions made while building this phase, that `docs/DECISIONS.md` (D1 to D9) does not already cover.

- Number them `P1-1`, `P1-2`, ...
- A decision that would change D1 to D9 does **not** go here. Stop and ask Harsh first.

## Template

```md
### P1-X · <short title>
- **Date:** YYYY-MM-DD
- **Task:** 1.X
- **Decision:** what was chosen
- **Reason:** why, in 1 to 3 sentences
- **Alternatives considered:** what else, and why not
```

---

<!-- decisions below -->

### P1-12 · Diff = name-status (-z) + -U0 patch, paired by order
- **Date:** 2026-12-04
- **Task:** 1.4
- **Decision:** Run `git diff --name-status -z base...head` for exact paths and statuses, and `git diff -U0 base...head` for hunks, with identical pinned options. Pair them by position, and throw if the counts differ.
- **Reason:** NUL-separated output gives exact paths (spaces, quotes, non-ASCII) and reliable statuses for deleted, renamed and binary files. The prototype's `parseAddedLines` read paths from `+++` lines, which misses binary files and mode-only changes and needs C-quote unescaping. Git emits files in the same order for the same options.
- **Alternatives considered:** Parsing paths from `diff --git a/X b/Y` headers (ambiguous with spaces); one `--raw -p -z` run (mixed format, harder to parse safely).

### P1-13 · Hunk boundaries come from header counts
- **Date:** 2026-12-04
- **Task:** 1.4
- **Decision:** After each `@@ -a,b +c,d @@` header, exactly `b` removed and `d` added lines are read. A mismatch throws. `\ No newline at end of file` is skipped.
- **Reason:** Content such as an added line `++ x` (shown as `+++ x`) or `diff --git` inside a file can never be taken for a header. Line numbers stay exact.
- **Alternatives considered:** The prototype's prefix-based loop (works for most input, but misreads header-like content).

### P1-14 · Pinned git diff options
- **Date:** 2026-12-04
- **Task:** 1.4
- **Decision:** Always pass `--no-color --no-ext-diff --no-textconv --no-relative --find-renames --ignore-submodules -O/dev/null --src-prefix=a/ --dst-prefix=b/` and `-c core.quotePath=false`. Raw git errors are replaced by `GIT_FAILED`.
- **Reason:** Local or global git config (external diff tools, textconv commands, noprefix, orderFile) must not change the output or run programs (S2). Raw stderr can quote repo content.
- **Alternatives considered:** Relying on default config (output varies per machine).

### P1-7 · `yaml` package for parsing the config
- **Date:** 2026-12-04
- **Task:** 1.3
- **Decision:** Add `yaml@^2` (approved by Harsh) and `zod@^4` (already in the stack).
- **Reason:** `.github/sameeksha.yml` is YAML (SPEC §9). `yaml` has no dependencies and no install scripts, ships its own types, rejects duplicate keys and caps alias expansion by default, and reports line numbers for errors.
- **Alternatives considered:** js-yaml (one extra dependency); switching the config to JSON (would change SPEC §9).

### P1-8 · Default `dataPolicy` is `client`
- **Date:** 2026-12-04
- **Task:** 1.3
- **Decision:** When a repo sets no `dataPolicy`, it is treated as `client`.
- **Reason:** It is the safe default. `debugPrompts` then stays off (S9) and the paid-key reminder is shown, unless a repo explicitly opts in with `internal`. SPEC §9 shows `internal` only as an example value.
- **Alternatives considered:** `internal` (a client repo that forgets the field would silently get the looser policy).

### P1-9 · Default model alias lives in `defaults.ts`
- **Date:** 2026-12-04
- **Task:** 1.3
- **Decision:** `DEFAULT_CONFIG.model = "gemini-flash-latest"`, overridable by `model:` in the config. The provider code never names a model.
- **Reason:** D1 says the model ID is configuration, not code. Config defaults are the single place for fallbacks (R6), so the provider just reads `config.model`.
- **Alternatives considered:** Making `model` required (breaks "every field is optional", SPEC §9).

### P1-10 · Strict config validation
- **Date:** 2026-12-04
- **Task:** 1.3
- **Decision:** Unknown keys are errors (zod `strictObject`). Limits must be positive integers (`maxWarningsInline` may be 0). The `model` ID may contain only `[A-Za-z0-9._-]`. `rulesFile` must be a repo-relative path with no `..`. Lists replace the defaults; `limits` and `layers` merge per key.
- **Reason:** A typo like `tokenbudget` would otherwise be silently ignored. The model ID goes into the Gemini request path, and `rulesFile` goes into `git cat-file <ref>:<path>`, so both are restricted.
- **Alternatives considered:** Lenient parsing with warnings (typos go unnoticed).

### P1-11 · Reading files at a ref: `rev-parse` + `cat-file`, refs validated first
- **Date:** 2026-12-04
- **Task:** 1.3
- **Decision:** `readFileAtRef` resolves the ref with `git rev-parse --verify <ref>^{commit}`, checks existence with `cat-file -e`, then reads with `cat-file blob`. It runs through `execFile` (no shell), with a timeout and no pager or prompt. Refs must match a safe pattern: no leading `-`, no spaces, no `:`.
- **Reason:** Same result as `git show <base>:<path>` (S3), but it tells "file missing" (use defaults) apart from "bad ref" (error). Validating the ref blocks option injection such as `--output=...`.
- **Alternatives considered:** `git show` and parsing its stderr (fragile).

### P1-5 · Logger shape: literal events, numeric fields, literal codes
- **Date:** 2026-12-04
- **Task:** 1.2
- **Decision:** The logger API takes an event name and an error code that must be string literals (enforced by a `string extends T ? never : T` type), plus fields that are numbers only. Runtime checks with strict patterns back this up: a bad value throws `LogShapeError`, whose message never contains the value. Caught errors go through `reduceError`, which keeps only an UPPER_SNAKE `code` and an HTTP `status`.
- **Reason:** S1 must hold even when someone passes a variable by mistake. The literal-only types catch that at compile time, and the runtime check catches `as` casts. Throwing is correct because a bad log call is a bug in Sameeksha (R2).
- **Alternatives considered:** A fixed enum of all events and codes (heavy upkeep while modules are still being written); sanitizing or truncating strings (still leaks fragments of code).

### P1-6 · Logs go to stderr through an injectable sink
- **Date:** 2026-12-04
- **Task:** 1.2
- **Decision:** The default sink writes one line per event to stderr, with keys sorted. `createLogger(sink)` lets tests and the Phase 3 Action supply their own sink.
- **Reason:** Keeps stdout clean for `--json` output, and gives deterministic lines (R5). The core stays independent of `@actions/core`.
- **Alternatives considered:** console.log (pollutes stdout); JSON log lines (harder to read in Actions logs, no benefit yet).

### P1-1 · TypeScript 6.0, not 7
- **Date:** 2026-12-04
- **Task:** 1.1
- **Decision:** Pin `typescript@~6.0.3`.
- **Reason:** typescript-eslint 8.74 (needed for typed lint rules like `no-floating-promises`, RULES C2) supports only `typescript <6.1`. TS 7 is the native Go port and its API is not yet supported by the lint tooling.
- **Alternatives considered:** TS 7 (breaks typed linting); TS 5.x (older for no gain).

### P1-2 · ESM + NodeNext modules
- **Date:** 2026-12-04
- **Task:** 1.1
- **Decision:** `"type": "module"`, `module`/`moduleResolution: nodenext`, imports use `.js` extensions. esbuild bundles to ESM `dist/index.js`.
- **Reason:** Node 24 and current deps (vitest, ESLint 10) are ESM-first; NodeNext makes tsc check imports exactly as Node resolves them.
- **Alternatives considered:** CommonJS (legacy; some deps are ESM-only).

### P1-3 · Lint enforces C1, C2, C6 without extra plugins
- **Date:** 2026-12-04
- **Task:** 1.1
- **Decision:** typescript-eslint `recommendedTypeChecked` + `no-explicit-any` (C1) + `no-floating-promises` (C2) + `no-restricted-syntax` on `ExportDefaultDeclaration` (C6, off for tool config files). `eslint-config-prettier` turns off formatting rules.
- **Reason:** Covers the code-style rules with the stack already listed; no `eslint-plugin-import` needed just for named exports.
- **Alternatives considered:** eslint-plugin-import `no-default-export` (extra dependency).

### P1-4 · Dev dependencies added
- **Date:** 2026-12-04
- **Task:** 1.1
- **Decision:** typescript ~6.0, vitest ^5, eslint ^10, @eslint/js ^10, typescript-eslint ^8, prettier ^3, eslint-config-prettier ^10, @types/node ^24, esbuild ^0.28.
- **Reason:** All in the CLAUDE.md §6 stack (or required glue for it). Major versions pinned with `^`/`~` (RULES P3). esbuild has a postinstall script, which npm 11 blocks by default; the build works without it because the platform binary comes as an optional dependency, so it was left unapproved (RULES P2).
- **Alternatives considered:** @vercel/ncc (esbuild is faster and simpler).
