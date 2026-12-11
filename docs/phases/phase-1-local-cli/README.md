# Phase 1: Local CLI

## Goal

Run a complete review of a local git diff from the terminal:

```bash
npm run review -- --base master --head HEAD
```

It reads the diff, builds context, calls Gemini, validates the output, and prints comments (pretty or `--json`). Nothing is posted to GitHub yet.

## Why this phase first

Everything that decides review quality (diff parsing, context, prompt, validation) can be built and tested on a laptop in seconds. GitHub integration comes in Phase 3 and reuses this exact core.

## Scope

**In:** project scaffold, config, git diff parsing, skip list, `.env` detection, rules parsing/validation, layer detection, context building with ts-morph, signatures, diagnostics, batching, prompt with nonce, Gemini provider, zod validation, line mapping, CLI output, logging wrapper.

**Out (later phases):** critic filter, verifier, caps (Phase 2); GitHub posting (Phase 3); fingerprints and re-reviews (Phase 4).

## Related decisions

D1 (provider, keys), D3 (diff, context, line mapping, batching, skip list), D4 (schema v0), D6 (rules, layers), D8 (nonce, logging).

## Tasks

### Foundation
- [x] **1.1 Scaffold.** `package.json`, `tsconfig.json` (strict), vitest, ESLint + Prettier, folder layout from `CLAUDE.md` §7, `npm test` / `lint` / `build` scripts. A trivial passing test.
- [x] **1.2 Logging wrapper** (`src/log`). Accepts only an allow-listed shape (counts, durations, error codes). Test: passing a string of code is a type error or throws (S1).
- [x] **1.3 Config loader** (`src/config`). zod schema for `.github/sameeksha.yml`, defaults in `defaults.ts`, merge user values. Read from a given git ref (S3). Test: missing file = defaults; invalid value = clear error.

### Git and filtering
- [x] **1.4 Diff runner + hunk parser** (`src/git`). Run `git diff -U0 <base>...<head>`, parse into `ChangedFile { path, status, hunks[], addedLines: Set<number> }`. Handle added, deleted, renamed, binary files. Reuse the logic of `parseAddedLines` from `docs/reference/findCalledSignatures.prototype.ts`. Tests with a temp repo.
- [x] **1.5 Skip list** (`src/filter`). Built-in globs (D3) + config `ignore` + `linguist-generated` from `.gitattributes`. `AndroidManifest.xml` / `Info.plist` are not skipped.
- [x] **1.6 `.env` detector.** Added `.env*` files produce a code-only BLOCKER finding; contents are never read (S5). Test that no file read happens.

### Rules
- [x] **1.7 Rules parser + validator** (`src/rules`). Parse `ai-rules.md` (D6 format, including `status: retired`). Validate unique IDs, layer, severity, prefix matches layer. Read from base ref. Clear error messages with line numbers.
- [x] **1.8 Layer detection + rule selection.** Built-in triggers per layer, rule `detect` keywords, config overrides. Scan `+` lines and imports. Select all active rules if < threshold, else detected layers + GENERAL.

### Context
- [x] **1.9 ts-morph project loader** (`src/context`). Load the repo's `tsconfig.json`, or an in-memory default with `allowJs`. Never install dependencies (S2).
- [x] **1.10 Context builder.** Per hunk: labeled diff lines (`L41 + ...`), enclosing block (cap 150, else ±30), imports, full file if < 300 lines. Output `FileContext`.
- [x] **1.11 Signatures via `SymbolResolver`.** `TsMorphResolver` implementing the interface. Port the logic of the design prototype `docs/reference/findCalledSignatures.prototype.ts` (calls on changed lines, alias resolution, skip node_modules/.d.ts/changed-in-PR, cut signature before body).
- [x] **1.12 Diagnostics.** `getPreEmitDiagnostics` for changed files only, filter "Cannot find module", format as short messages (`file:line message`).

### Batching and prompt
- [x] **1.13 Batching** (`src/batch`). chars ÷ 4 estimate, budget from config, keep linked changed files together, split oversized files by hunk, > maxBatches = summary-only flag.
- [x] **1.14 Prompt builder** (`src/prompt`). Instructions (real problems only, no style, empty is fine, injection = report), selected rules, diagnostics, code in nonce boundaries (S4). Snapshot test with a fixed nonce injected for testing only.

### Model and validation
- [x] **1.15 `ReviewProvider` + Gemini provider** (`src/providers`). `@google/genai`, structured JSON output matching schema v0 with property ordering, model from config, key from `GEMINI_API_KEY` env, timeout, retry on 429/5xx (R4). Missing key = skip message, exit 0.
- [x] **1.16 Schema + zod** (`src/review`). Schema v0 with `superRefine` (COMMIT needs `fixCode`, GUIDE needs `fixSteps`). Invalid comments dropped and counted.
- [x] **1.17 Line mapping.** Check `line` is a `+` line and text matches `quote` (trimmed). Mismatch: search hunk for quote, fix line. Not found: move to summary notes. Multi-line: `startLine` and `line` both `+` lines in one hunk, else COMMIT becomes GUIDE.

### CLI
- [x] **1.18 CLI** (`src/cli`). `sameeksha review --base <ref> --head <ref> [--json] [--config <path>]`. Pretty output grouped by file with severity icons; `--json` prints the validated `ReviewResult`. Exit 0 on AI failure (R1).
- [x] **1.19 Try it on real repos.** Run against 3+ real diffs (e.g. linkedin-writer PR branches). Record results in `TESTING.md`.

## Deliverables

- `src/` modules above with unit tests.
- A working CLI.
- Updated `TESTING.md`, `CHANGELOG.md`, `DECISIONS.md` for this phase.

## Exit criteria

- [x] All tasks ticked, `npm test` and `npm run lint` pass.
- [x] CLI runs end to end on at least 3 real diffs.
- [x] 100% of printed comments are on real `+` lines (after line mapping).
- [x] 100% valid JSON after zod on 10 consecutive runs.
- [x] A missing key, a 429, and an invalid model response all exit 0 with a clear message.
- [x] Tests exist for S1, S2, S3, S4, S5, S9 (the rules that apply to this phase).
- [x] Harsh has run the CLI himself and confirmed (2026-12-09).
