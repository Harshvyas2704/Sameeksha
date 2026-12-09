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

### P1-49 · Gemini call: `@google/genai@^3`, `responseJsonSchema`, our own retries
- **Date:** 2026-12-08
- **Task:** 1.15
- **Decision:** Add `@google/genai@^3` (in the stack). Call `models.generateContent` with `systemInstruction` = prompt.system, one user part = prompt.user, `responseMimeType: "application/json"`, `responseJsonSchema` (JSON Schema with `propertyOrdering`), `temperature: 0`. The SDK's own retries stay off (`retryOptions` unset): we retry at most 2 times, only on 429 / 5xx, after 2 s and 4 s (`AI_LIMITS`). Per-request timeout 120 s via `httpOptions.timeout`. Text is read from the first candidate's non-thought parts.
- **Reason:** Checked in the SDK 3.8 typings: `responseJsonSchema` is the current structured-output field and supports `propertyOrdering`. The SDK sends the key as `x-goog-api-key` (S6, verified by a test through the real SDK with a fake `fetch`). Owning the retry loop keeps R4 exact and testable. `temperature: 0` helps R5.
- **Alternatives considered:** `responseSchema` (OpenAPI subset, older); SDK retries (default 5 attempts, also on other codes).

### P1-50 · Provider returns a validated result; failures are coded `ProviderError`s
- **Date:** 2026-12-08
- **Task:** 1.15
- **Decision:** `ReviewProvider.review(prompt) → ProviderReview { result, droppedComments, inputTokens, outputTokens }`. The provider parses and validates with `src/review/schema.ts` before returning (R3). Every failure becomes a `ProviderError` with a code (`AI_NO_KEY`, `AI_AUTH`, `AI_BAD_REQUEST`, `AI_RATE_LIMITED`, `AI_UNAVAILABLE`, `AI_TIMEOUT`, `AI_NETWORK`, `AI_EMPTY_RESPONSE`, `AI_BAD_JSON`); the raw SDK error is dropped. `createGeminiProvider` reads `GEMINI_API_KEY` and throws `AI_NO_KEY` when it is missing.
- **Reason:** SPEC §6 says the provider returns a `ReviewResult`. Coded errors let core code exit 0 with a clear reason (R1) and log a code without content (S1).
- **Alternatives considered:** Returning raw JSON for core to validate (every provider would need the same glue).

### P1-51 · Schema v0 details
- **Date:** 2026-12-08
- **Task:** 1.16
- **Decision:** The model returns `{ comments, summary }` (comments first, so the summary reflects them); code adds `schemaVersion: 0`. The envelope must be valid or the whole response is `AI_BAD_JSON`. Each comment is validated alone with zod `superRefine` (COMMIT needs `fixCode`, GUIDE needs non-empty `fixSteps`, `startLine ≤ line`) and dropped if invalid. Size limits (`REVIEW_LIMITS`: 100 comments, title 200, body 4,000, fixCode 4,000, 20 steps...) are enforced in zod, not trusted to the model.
- **Reason:** One bad comment should not sink a useful review. Asking the model for a constant version number only adds a way to fail.
- **Alternatives considered:** Rejecting the whole response on any bad comment (loses good comments).

### P1-52 · Line mapping details
- **Date:** 2026-12-08
- **Task:** 1.17
- **Decision:** Quotes are compared trimmed, after stripping a copied label (`L41 + `, `+ `). If `line` does not hold the quote, the file's `+` lines are searched and the match closest to `line` wins; `startLine` shifts by the same amount. A comment whose path is not a reviewed file, or whose quote is on no `+` line, becomes a note. A range must be all `+` lines in one hunk; otherwise `startLine` is dropped and a COMMIT becomes GUIDE with a generated step ("Replace lines X to Y with the example code below...") unless steps exist. `startLine === line` is treated as a single line.
- **Reason:** D3/D4. Closest match handles repeated lines (`save(user);` twice). Keeping the model's code as an example is more useful than dropping the fix.
- **Alternatives considered:** Fuzzy (non-exact) quote matching (risks wrong lines).

### P1-53 · Pipeline order and failure handling
- **Date:** 2026-12-08
- **Task:** 1.18
- **Decision:** `runReview` (src/review/run.ts): resolve refs → config and rules from base → diff, `.env` names, skip list → layer detection and rule selection → create the provider (missing key = skip before any ts-morph work) → contexts, signatures, diagnostics, links → batches → one prompt and provider call per batch → line mapping. A provider error on the first batch = `skipped`, on a later batch = `partial` (earlier comments kept, no more calls). More than `maxBatches` = `skipped` with `PR_TOO_LARGE` and the D3 summary, **no AI call** in Phase 1. Batch summaries are joined. Comments are sorted by diff order, then line. The report is plain data (A3); the provider factory is passed in (A1).
- **Reason:** R1 (AI failures never fail), S3, S5. Stopping after a 429 avoids hammering a limited key. A summary-only AI call for huge PRs can come in Phase 2 if wanted.
- **Alternatives considered:** Continuing after a failed batch (likely fails again for 429 / auth).

### P1-54 · CLI shape, exit codes and bundle
- **Date:** 2026-12-08
- **Task:** 1.18
- **Decision:** `sameeksha review --base <ref> [--head <ref>=HEAD] [--json] [--config <path>]`, parsed with `node:util` `parseArgs` (no new dependency). Exit 0 = done, also on AI failure (R1); 1 = invalid config / rules, bad ref, not a repo, or a bug (only the error type is printed, R2/S1); 2 = bad arguments. `--json` prints the whole `ReviewReport` (it contains the `ReviewResult` fields plus notes, findings, skipped files, stats). The repo is the git top folder of the current directory. `npm run review` builds first; the esbuild banner defines `require`, `__filename`, `__dirname`, which ts-morph's bundled TypeScript needs in an ESM bundle.
- **Reason:** Matches the task and CLAUDE.md §8. A report superset keeps one JSON shape for the CLI and the Phase 3 Action.
- **Alternatives considered:** A CLI library like commander (dependency for four flags); printing only `ReviewResult` (loses env findings and notes).

### P1-55 · Gemini API version pinned to `v1beta`
- **Date:** 2026-12-09
- **Task:** 1.19 (found in the first real run)
- **Decision:** The SDK client is created with `httpOptions.apiVersion: "v1beta"` (`GEMINI_API_VERSION` in `defaults.ts`). Client creation moved to `createGeminiClient(apiKey, fetch?)` so tests build the same client with a fake `fetch`.
- **Reason:** `@google/genai` 3.8 calls `v1` by default, and `v1` does not serve the default model alias `gemini-flash-latest`: every review got a 404 (`AI_BAD_REQUEST`). The same call on `v1beta` works. A test asserts the request URL contains `/v1beta/` and fails if the version goes back to `v1`.
- **Alternatives considered:** Changing the default model to a fixed version like `gemini-2.5-flash` (works on `v1`, but D1 wants the model to stay config, and a `-latest` alias in a user's config would still break).

### P1-56 · CLI `--model` flag and an `ai.waiting` log line
- **Date:** 2026-12-09
- **Task:** 1.19 (found in the real runs)
- **Decision:** `sameeksha review --model <id>` overrides the config's `model` for that run. It is checked with the same `ModelIdSchema` as the config file (now exported from `src/config/schema.ts`); a bad ID exits 2. The default model does not change. Before every Gemini attempt the provider logs `ai.waiting attempt=<n> timeoutSeconds=120`.
- **Reason:** On 2026-12-09 `gemini-flash-latest` answered 504/503 on all 3 attempts while `gemini-2.5-flash` answered at once, and the only way to change the model was a commit to the reviewed repo's base branch. D1 keeps the model as configuration; a flag is one more way to set it. A run waited ~6 minutes with no output, so the log line shows it is still working (numbers only, S1).
- **Alternatives considered:** A `SAMEEKSHA_MODEL` environment variable (less visible in a command); changing the default model (D1, and the alias may recover).

### P1-57 · Dropped comments are logged by reason; model step numbers are stripped
- **Date:** 2026-12-09
- **Task:** 1.19 (found in the real runs)
- **Decision:** `validateReview` also returns `dropReasons`, a count per reason from a fixed list (`DROP_REASONS`: `commitWithoutFix`, `guideWithoutSteps`, `startAfterLine`, `bad<Field>` for each schema field, `notObject`, `overLimit`, `other`). The first zod issue decides the reason. The provider logs `WARN ai.comments_dropped code=AI_COMMENTS_DROPPED <reason>=<n>` when anything was dropped. In `fixSteps`, one leading `1.`, `1)`, `Step 1:` or bullet is removed before validation; a step that is empty afterwards fails as before.
- **Reason:** In a real run Gemini wrote 3 comments and 1 was dropped, with no way to tell which rule it broke. Reason keys come from our schema, not from the model, so the log stays numbers-only (S1). The model numbered its own steps and the CLI printed "1. 1. …"; GitHub rendering (Phase 3) would have done the same. Stripping one marker is a format fix, not a guess about content (R3 still drops invalid comments).
- **Alternatives considered:** Logging zod messages (can quote model output, S1); telling the model not to number steps (changes the approved prompt, and models do not always obey); stripping in each renderer (two places to keep in step).

### P1-46 · Prompt = system (instructions + rules) and user (code in boundaries)
- **Date:** 2026-12-08
- **Task:** 1.14
- **Decision:** `buildPrompt` returns `{ system, user, nonce }`. The system message holds Sameeksha's instructions (D4 prompt rules, D8 injection handling, field rules for `line`/`quote`/`startLine`, severity caps, fix types, "dependencies are not installed") and the selected rules with layer and default severity. The user message holds a short header (batch n of m, detected layers) and one boundary per file. Everything taken from the PR (code lines, removed lines, block names, imports, signatures, compiler messages, the path) is inside the boundary. Rules come from the base branch and stay outside.
- **Approved:** Harsh approved the instruction wording on 2026-12-08.
- **Reason:** The model gets one trusted channel (system) and one data channel (user). Signatures and compiler messages quote PR code, so they need the boundary too.
- **Alternatives considered:** Everything in one message (instructions and data mixed).

### P1-47 · Nonce: 12 hex chars from `crypto.randomBytes`, checked against all PR text
- **Date:** 2026-12-08
- **Task:** 1.14
- **Decision:** A new nonce per prompt (6 random bytes, hex). If it appears (case-insensitive) anywhere in the text that goes inside a boundary, pick another. After 10 collisions, throw `NonceError` (a bug, R2). Tests pass a fixed `NonceSource` as a second argument. Production code never passes one.
- **Reason:** S4 / D8. Checking every untrusted string (including the path) means code can never write a matching end marker.
- **Alternatives considered:** A module-level override for tests (easy to leave on by mistake).

### P1-48 · Boundary attributes are JSON-quoted; removed lines sit where a diff shows them
- **Date:** 2026-12-08
- **Task:** 1.14
- **Decision:** The opening line is `<<CODE_<nonce> file="<JSON-quoted path>" status=<status> [part=i/n]>>`. Inside: `### Lines a-b (in <block names>)` or `### Whole file`, labeled lines with each hunk's removed lines placed before its first `+` line (after the anchor line for a pure deletion, before line 1 at the top of the file), then `### Imports`, `### Called functions`, `### Type errors` when present.
- **Reason:** A path can contain quotes, `>>` or newlines; JSON quoting keeps it on one line. Placing removed lines inline reads like a normal diff and matches the batch estimate (P1-42), with no duplicate `+` lines.
- **Alternatives considered:** A separate diff section per hunk (repeats every `+` line).

### P1-42 · What the token estimate counts
- **Date:** 2026-12-08
- **Task:** 1.13
- **Decision:** `estimateFileTokens` = ceil(chars ÷ 4) over: a fixed header allowance (`BATCH_ESTIMATE.fileHeaderChars`, 120) + path, labeled snippet lines (`labelLine` + newline), removed lines (`    - text`), labeled import lines, signatures (file + text), and formatted diagnostics. The estimate uses the same label functions the prompt will use.
- **Reason:** D3 says characters ÷ 4 on the code sent. Counting the labels and extras keeps the estimate close to the real prompt without rendering it. Instructions and rules are outside the 26k code budget.
- **Alternatives considered:** Counting raw source characters only (under-counts labels and signatures); a real tokenizer (new dependency, provider-specific).

### P1-43 · Links come from the compiler; a group too big is broken up
- **Date:** 2026-12-08
- **Task:** 1.13
- **Decision:** `attachLinks` (src/context) fills `FileContext.linkedFiles` with the other changed files each file imports or re-exports from, resolved by ts-morph (tsconfig `paths`, barrels), real paths inside the repo only. Batching treats links as undirected and chains them (A→B→C is one group). A group that fits the budget becomes one unit. A group over the budget is packed file by file.
- **Reason:** D3 wants linked files in one batch. Regex on import strings cannot resolve aliases. Breaking an oversized group is the only option that still respects the budget.
- **Alternatives considered:** Splitting a big group into the largest sub-groups that fit (more code, small gain for now).

### P1-44 · Splitting by snippet, then by lines; every part keeps imports and signatures
- **Date:** 2026-12-08
- **Task:** 1.13
- **Decision:** A file over the budget is split along its snippets (each holds one or more merged hunks), packed in order into parts. A snippet too big on its own (e.g. a new 3,000-line file) is cut into runs of whole lines. Each part keeps the file's imports and signatures. A hunk goes to the part showing its first `+` line, a diagnostic to the part showing its line. At least half the budget is kept for code in each part. Parts are numbered (`part: { index, count }`).
- **Reason:** "Split by hunks" (D3), but merged snippets are the smallest units that do not cut a function in half. Imports and signatures are small and help every part.
- **Alternatives considered:** One hunk per part (a split inside one merged snippet would repeat lines).

### P1-45 · First-fit decreasing, then diff order
- **Date:** 2026-12-08
- **Task:** 1.13
- **Decision:** Units are placed largest first into the first batch with room (ties by diff order). Then files are sorted by diff order inside each batch (parts in order), and batches by their first file. More than `limits.maxBatches` batches sets `summaryOnly`. The batches are still returned, so the summary step can use them.
- **Reason:** Largest-first packs tighter than diff order, so fewer requests. The final ordering makes the prompt read in diff order. No randomness (R5).
- **Alternatives considered:** Packing in diff order (more batches for the same PR).

### P1-40 · Which compiler errors count as "missing dependency"
- **Date:** 2026-12-06
- **Task:** 1.12
- **Decision:** Besides "Cannot find module" (2307, 2792), these are dropped because they only mean dependencies or their types are not installed: 2882 (side-effect import), 7016 (no declaration file), 2875 and 7026 (JSX runtime / JSX types missing), 2580 / 2591 (Node types), 2582 / 2593 (test runner types), 2688 (type definition file). 2304 "Cannot find name" is kept. Checked on a React Native-style `.tsx` file with no `node_modules`.
- **Reason:** D3 filters "Cannot find module" because dependencies are never installed (S2). Without node_modules, every JSX tag and every `process`/`describe` also produces an error, which would bury the real ones. 2304 is also what a real typo gives, so it stays even though RN globals like `__DEV__` trigger it.
- **Alternatives considered:** Filtering only 2307 (a React file gets one 7026 per JSX tag); also filtering 2304 (hides real typos).

### P1-41 · Only errors the model can see, `+` lines first, capped
- **Date:** 2026-12-06
- **Task:** 1.12
- **Decision:** Keep only errors located in the changed file itself and on a line inside its snippets. Remove repeats, sort errors on `+` lines first, then by line, and keep at most `CONTEXT_LIMITS.maxDiagnosticsPerFile` (10). Messages are the top line of the chain, whitespace collapsed, cut to 300 characters. Global and tsconfig errors (no file or line) are dropped. Files whose text does not match head get none.
- **Reason:** An error on a line the model cannot see cannot be explained or fixed in a comment. Errors on `+` lines are the ones this PR most likely caused.
- **Alternatives considered:** Every error in the file (pre-existing errors in a big file flood the prompt); `+` lines only (misses an error the change causes in a nearby unchanged line).

### P1-37 · Call sites are found in core, resolved through `SymbolResolver.resolve(file, line, column)`
- **Date:** 2026-12-06
- **Task:** 1.11
- **Decision:** The interface is exactly SPEC §6: `resolve(file, line, column) → Signature | null` (1-based). Core code (`attachSignatures`) finds call sites with a regex on each `+` line (`name(`, `obj.name(`, `name<T>(`, keywords skipped) and asks the resolver about each name. `TsMorphResolver` maps the position to an identifier, follows aliases (imports, re-exports, barrels) and returns the declaration's signature.
- **Reason:** Keeps RULES A2 (no ts-morph in core) and the SPEC interface, and the same core code will work with an LSP resolver later (D3 v2), which also answers "definition at position". The prototype walked the AST for calls, which ties call finding to ts-morph. Only the line where a call starts counts, as in the prototype.
- **Alternatives considered:** Adding a `findCalls` method to the interface (changes SPEC §6); porting the prototype's AST walk into core (breaks A2).

### P1-38 · What is skipped, and limits
- **Date:** 2026-12-06
- **Task:** 1.11
- **Decision:** No signature for: `node_modules` and `.d.ts` declarations; declarations whose real path is outside the repo or in `.git/` (P1-32, e.g. through tsconfig `paths`); functions with a `+` line anywhere in their declaration in any changed file (skipped files too); declarations already fully inside the same file's snippets; repeats. At most `CONTEXT_LIMITS.maxSignaturesPerFile` (20) per file, in text order. Files whose ts-morph text does not match head (`astMatchesHead: false`) get none.
- **Reason:** D3 skip list, plus not sending what the prompt already shows. The outside-repo check stops a PR from pulling runner files into the prompt through `paths`.
- **Alternatives considered:** No cap (a generated-looking file with hundreds of calls could flood the batch).

### P1-39 · Which declarations get a signature
- **Date:** 2026-12-06
- **Task:** 1.11
- **Decision:** Function declarations, class methods, `const x = (...) => ...` / function expressions (from `const` to `=>`), and interface method signatures. Not classes, constructors (`new X()`), variables or types. JSDoc is not included, as in the prototype.
- **Reason:** These are the shapes the prototype handled, plus interface methods, which are common for typed API clients and cost nothing (already a signature).
- **Alternatives considered:** Including JSDoc (useful but can be long; revisit after evals in Phase 2).

### P1-33 · Enclosing block = outermost function/class that fits in 150 lines
- **Date:** 2026-12-06
- **Task:** 1.10
- **Decision:** For each hunk, walk up from the first changed code line through the AST. Among the functions, methods, classes, arrow functions and type declarations that contain the whole hunk, take the **outermost** one with at most 150 lines. An arrow or function expression assigned to a `const` is widened to its variable statement (`const Profile = () => {...}`), and JSDoc is included. If none fits, or the hunk spans two blocks, use ±30 lines around the change, clamped to the file.
- **Reason:** "Outermost that fits" gives a change inside a `useEffect` callback the whole component when the component is small, and only the callback when the component is huge (D3 example: 900-line component → ±30, unless the change sits in a small inner function).
- **Alternatives considered:** Innermost block (often just a 3-line callback, too little context); outermost block regardless of size (D3 caps it at 150).

### P1-34 · A whole file replaces blocks and imports
- **Date:** 2026-12-06
- **Task:** 1.10
- **Decision:** A file with fewer than 300 lines is sent whole as one snippet, with no separate import section. Hunk contexts are still computed (batching may use them). Otherwise, the hunk contexts are merged into sorted snippets without overlaps, and the import section lists only the import lines no snippet already shows. Non-TS/JS files get windows and no import section.
- **Reason:** The whole file already holds the enclosing blocks and the imports. Sending them twice only costs tokens.
- **Alternatives considered:** Sending all four layers always (duplicates); regex imports for non-TS files (low value next to a window).

### P1-35 · File text comes from the head ref; ts-morph must match it
- **Date:** 2026-12-06
- **Task:** 1.10
- **Decision:** `buildContexts` reads each file with `git cat-file` at the head ref. It uses the ts-morph `SourceFile` (read from disk) only if its text is identical. Otherwise that file gets windows instead of blocks, and the count is logged (`headMismatch`).
- **Reason:** Line numbers must match the diff, or comments land on the wrong lines. Reading at head also never follows a symlink on disk.
- **Alternatives considered:** Trusting the working tree (wrong lines when it differs from head).

### P1-36 · Line labels
- **Date:** 2026-12-06
- **Task:** 1.10
- **Decision:** `L41 + text` for a `+` line, `L40   text` for unchanged context, `    - text` (no number) for a removed line. `labelLine` and `labelHunk` live in `src/context/format.ts` for the prompt builder.
- **Reason:** D3 labels lines with their new-file number. Removed lines have no new-file number, and a comment may only target a `+` line.
- **Alternatives considered:** Old line numbers on removed lines (the model could pick them as targets).

### P1-29 · `ts-morph@^28`
- **Date:** 2026-12-05
- **Task:** 1.9
- **Decision:** Add `ts-morph@^28` (in the CLAUDE.md §6 stack). It bundles its own TypeScript (6.0.2), which is the compiler used for the reviewed repo.
- **Reason:** Stack choice for code analysis. No install scripts. Using the bundled compiler keeps the reviewed repo's own `typescript` (never installed, S2) out of the picture.
- **Alternatives considered:** Raw TypeScript compiler API (more code for AST walking in 1.10 to 1.12).

### P1-30 · Root `tsconfig.json`, parsed with the TypeScript API, with forced options
- **Date:** 2026-12-05
- **Task:** 1.9
- **Decision:** Only `<repo>/tsconfig.json` is used. It is read with `ts.readConfigFile` + `parseJsonConfigFileContent`: missing or invalid JSON → in-memory default (`allowJs`, `checkJs: false`, ESNext, Bundler resolution, `skipLibCheck`, not strict). Problems such as an `extends` into a missing `node_modules` are counted and logged (`TSCONFIG_PARTIAL`), and the readable options are kept. `noEmit: true` and `allowJs: true` are always forced. `checkJs` stays as configured.
- **Reason:** ts-morph silently drops a broken `extends`. Parsing it ourselves makes that visible as a count. `noEmit` guarantees nothing is written into the repo. `allowJs` lets changed `.js` files load in TS repos without turning on JS type errors.
- **Alternatives considered:** Nearest tsconfig per changed file (better for monorepos, but more work; revisit after 1.19 runs on real repos); `jsconfig.json` support (later if needed).

### P1-31 · Files are read from disk, added on demand
- **Date:** 2026-12-05
- **Task:** 1.9
- **Decision:** The project uses the real file system, so the PR head must be checked out in `repoDir` (true in the Action after checkout; the CLI (1.18) should check that `--head` is the checked-out commit). No files are added up front (`skipAddingFilesFromTsConfig`, `skipFileDependencyResolution`). `addChangedFiles` adds the changed code files, and the type checker loads imports when it needs them.
- **Reason:** Loading every file from a large tsconfig is slow, and only changed files and what they import matter (D3).
- **Alternatives considered:** An in-memory file system filled from `git cat-file` at head (would need every imported file too).

### P1-32 · Changed files must really live inside the repo, outside `.git/`
- **Date:** 2026-12-05
- **Task:** 1.9
- **Decision:** `addChangedFiles` resolves each path with `realpath` and skips it if the real location is outside the repo or inside `.git/`. Missing files and broken links are skipped.
- **Reason:** A PR can add `x.ts` as a symlink to `.git/config` (where `actions/checkout` keeps the token) or to a file on the runner. Without this check its text would be sent to the model as code. 1.11 must apply the same check to the files that signatures come from.
- **Alternatives considered:** Checking the path string only (symlinks get through).

### P1-26 · Layer detection = case-insensitive substring match
- **Date:** 2026-12-05
- **Task:** 1.8
- **Decision:** A layer is detected when any of its triggers appears, lowercased, as a substring of a `+` line or an import statement of a reviewable file. Triggers = `BUILT_IN_LAYER_TRIGGERS` (in `src/config/defaults.ts`) + `detect` keywords of active rules on that layer + config `layers.<LAYER>.add`. GENERAL is always detected. Retired rules' keywords are not used.
- **Reason:** D6 asks for text matching biased toward including too much. Substrings catch `handleLogout`, `FETCH(` and `navigation.reset` without a word-boundary rule per keyword. A false positive costs a few tokens.
- **Alternatives considered:** Word-boundary or regex triggers (misses `handleLogout`, harder for tech leads to write); file-extension rules like `.tsx` → UI (D6 says text, and the logout example must not turn UI on).

### P1-27 · Imports come from the head file, extracted with regexes
- **Date:** 2026-12-05
- **Task:** 1.8
- **Decision:** `selectRulesForChanges` reads each reviewable file at the head ref (`git cat-file`, one at a time) and `extractImports` pulls out import statements: JS/TS (also multi-line, `require`, dynamic `import()`), plus single-line `import x.y` (Swift, Kotlin, Java) and Python `from x import y`.
- **Reason:** Keyword matching only needs the import text, not an AST. ts-morph arrives in 1.9 and only covers TS/JS, while layer detection should also work on native files. Reading at the head ref matches the diff, not whatever is checked out.
- **Alternatives considered:** Waiting for ts-morph (TS/JS only, couples detection to the context builder); scanning the whole file (turns on layers for code the PR did not touch).

### P1-28 · Rule selection threshold is inclusive
- **Date:** 2026-12-05
- **Task:** 1.8
- **Decision:** With fewer than `limits.ruleFilterThreshold` active rules, all are sent. At the threshold or above, only rules of detected layers plus every GENERAL rule are sent. Order follows the rules file.
- **Reason:** D6 says "fewer than 25 = send all. 25 or more = filter".
- **Alternatives considered:** None.

### P1-23 · Strict rules-file parsing, all problems reported at once
- **Date:** 2026-12-05
- **Task:** 1.7
- **Decision:** Every `##` heading must be a rule (`## SEC-01: Title`). The fields are the `- key: value` lines right after the heading. Unknown or repeated fields are errors, and values are case-sensitive (`SECURITY`, `BLOCKER`, `active`). A description is required. The first non-field line starts the body, so later bullets stay in the body. HTML comments are removed outside code fences, and `##` lines inside fences are not headings. All problems are collected and thrown together in one `RulesError` (`RULES_INVALID`), sorted by line.
- **Reason:** D6 says an invalid file fails with a clear message. One list with line numbers lets the tech lead fix everything in one edit. Strict fields catch typos like `detects:` that would otherwise be ignored silently. The template keeps its format help in a comment, which must not be parsed.
- **Alternatives considered:** A markdown parser library (new dependency for a small line format); stopping at the first error (slow fix loop); case-insensitive values (two spellings of the same thing).

### P1-24 · ID uniqueness by prefix + number
- **Date:** 2026-12-05
- **Task:** 1.7
- **Decision:** IDs match `PREFIX-<digits>`. `SEC-1` and `SEC-01` count as the same ID. Retired rules are parsed and validated like active ones, so their IDs stay reserved, and `activeRules()` leaves them out.
- **Reason:** D6 says IDs are never reused. Treating different zero padding as different IDs would allow a reuse that looks like a new rule.
- **Alternatives considered:** Exact string comparison (allows `SEC-1` next to `SEC-01`).

### P1-25 · Missing rules file = no repo rules
- **Date:** 2026-12-05
- **Task:** 1.7
- **Decision:** If `config.rulesFile` does not exist at the base ref, `loadRules` returns `[]` and logs `rules.missing`. The review still runs with the general instructions.
- **Reason:** Matches the config loader (missing file = defaults). A repo can try Sameeksha before writing rules.
- **Alternatives considered:** Failing the run (blocks first use for no safety gain).

### P1-20 · `.env*` files are kept out of the diff by git itself
- **Date:** 2026-12-05
- **Task:** 1.6
- **Decision:** Both `getChangedFiles` diff runs add the pathspec `:(top,glob,icase,exclude)**/.env*`. A separate `getEnvFileChanges` runs `git diff --name-status -z` with the matching include pathspec, so env files are known by name and status only. `applySkipList` also skips any `.env*` path as a second line of defense.
- **Reason:** S5 says `.env` contents are never read. Before this, the 1.4 diff put their added lines into `ChangedFile.hunks` in memory. Filtering after the fact would still have read them.
- **Alternatives considered:** Diffing everything and dropping env files afterwards (contents already read); one name-status run for both (breaks the order pairing from P1-12).
- **Known limit:** detection is by name. A `.env` file renamed to `config.txt` shows up as an added `config.txt` with its contents, like any other file.

### P1-21 · Which `.env*` files get a BLOCKER (approved by Harsh)
- **Date:** 2026-12-05
- **Task:** 1.6
- **Decision:** A `.env*` file (name starts with `.env`, any folder, any case, including `.envrc`) gets a BLOCKER when the PR adds, modifies or renames into it. No BLOCKER when it is deleted (deleting it is the fix), or when the name ends in `.example`, `.sample` or `.template` (`ENV_TEMPLATE_SUFFIXES` in defaults). No `.env*` file is ever read or sent, templates included.
- **Reason:** A secret added to an already-tracked `.env` is just as leaked as a new file. Templates are committed on purpose, and a BLOCKER on them is noise. This refines the wording "if one is added" in D3.
- **Alternatives considered:** Added files only (misses new secrets in a tracked file); BLOCKER on templates too (noise).

### P1-22 · Code-made findings are file-level (`FileFinding`)
- **Date:** 2026-12-05
- **Task:** 1.6
- **Decision:** The env finding is a `FileFinding` (in `src/types.ts`): `path, severity, layer, ruleId, title, body, fixType: "GUIDE", fixSteps`, with no `line` or `quote`. It is SECURITY / BLOCKER / GUIDE, `ruleId: null`. The text never includes the path.
- **Reason:** A D4 `Comment` needs `quote` and a `+` line, which would mean reading the file. GitHub supports file-level review comments for Phase 3. The path comes from the PR author and could carry markdown, so it stays out of the text.
- **Alternatives considered:** Faking `line: 1` with an empty quote (breaks line validation and S5).

### P1-15 · `picomatch` for globs
- **Date:** 2026-12-05
- **Task:** 1.5
- **Decision:** Add `picomatch@^4` (and `@types/picomatch@^4` as a dev dependency).
- **Reason:** Listed in the CLAUDE.md §6 stack. No dependencies, no install scripts, already in the tree through vitest. Brace and `**` support we'd otherwise write by hand.
- **Alternatives considered:** `minimatch` (has dependencies); Node's `path.matchesGlob` (no `nocase` or `dot` options).

### P1-16 · `linguist-generated` comes from the base ref via `git check-attr --source`
- **Date:** 2026-12-05
- **Task:** 1.5
- **Decision:** Run `git -c core.attributesFile=/dev/null check-attr --source=<base> -z --stdin linguist-generated` for all changed paths. `set` and `true` count as generated; `unset`, `false` and unspecified do not.
- **Reason:** Same reasoning as S3: a PR must not mark its own files as generated to hide them from review. Git applies its own pattern rules, including nested `.gitattributes` files, so we don't reimplement them. Needs git 2.40+ (CI runners and local git are newer).
- **Alternatives considered:** Parsing the root `.gitattributes` ourselves (misses nested files, re-implements gitattributes matching); reading it from the working tree (PR head controls it).

### P1-17 · Built-in skip globs
- **Date:** 2026-12-05
- **Task:** 1.5
- **Decision:** The D3 list lives in `BUILT_IN_SKIP_GLOBS` in `src/config/defaults.ts`. Details: lockfiles = `*.lock` + `package-lock.json`, `npm-shrinkwrap.json`, `pnpm-lock.yaml`, `bun.lockb`, `go.sum`; `Pods/` is skipped in any folder (not only `ios/`); `*.min.*`, `*.map`, `*.snap`, `__snapshots__/`; images include `.svg`. Matching is case-insensitive (`LOGO.PNG`) and includes dot folders (`.next/`).
- **Reason:** Covers the common cases named in D3 with a short list. Native iOS repos keep `Pods/` at the root.
- **Alternatives considered:** Exact file names for every lockfile (longer list, same effect).

### P1-18 · Config `ignore` glob semantics
- **Date:** 2026-12-05
- **Task:** 1.5
- **Decision:** A glob with a `/` matches from the repo root (`src/generated/**`). A glob without a `/` matches the file name in any folder (`*.pb.ts`), like `.gitignore`. Dotfiles match. Case-sensitive. `ignore` adds to the built-in list, it never replaces it.
- **Reason:** Matches what people expect from `.gitignore`. picomatch's `basename` option also applies to globs with `/`, so the rewrite (`*.pb.ts` → `**/*.pb.ts`) is done in our code.
- **Alternatives considered:** Plain picomatch semantics (`*.pb.ts` would match root files only, a likely surprise).

### P1-19 · Skip order and what "always reviewed" overrides
- **Date:** 2026-12-05
- **Task:** 1.5
- **Decision:** Checks run in this order, first match wins: `binary` → `no-added-lines` → always-reviewed (`AndroidManifest.xml`, `Info.plist`: keep) → `built-in` → `config-ignore` → `linguist-generated`. Files with no `+` lines (deleted, mode-only, empty, pure deletions) are skipped.
- **Reason:** A comment can only target a `+` line (D3, hard rule 7), so a file without one has nothing to review. The two manifests beat every glob, including `ignore` and `linguist-generated`, because D3 calls them security-relevant. Trade-off: if a repo commits `ios/Pods/`, its vendored `Info.plist` files are reviewed too.
- **Alternatives considered:** Letting built-in folder globs (`Pods/`, `build/`) skip the manifests (lets a skip glob hide a security-relevant file).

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
