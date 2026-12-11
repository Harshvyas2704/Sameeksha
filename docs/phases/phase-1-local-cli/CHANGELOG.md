# Phase 1: Local CLI · Changelog

Append one entry per task, newest at the top. Keep it factual: what changed and where.

## Template

```md
### YYYY-MM-DD · Task 1.X: <task name>
- **PR:** #<number>
- **Added:** src/..., tests/...
- **Changed:** ...
- **Removed:** ...
- **Notes:** anything the next task should know
```

---

<!-- entries below -->

### 2026-12-09 · Task 1.19: Try it on real repos
- **PR:** (branch `docs/real-repo-runs`)
- **Changed:** docs/phases/phase-1-local-cli/TESTING.md (manual runs, what held up, bugs fixed, Phase 2 eval cases), docs/phases/phase-1-local-cli/README.md (1.19 and all exit criteria ticked), docs/ROADMAP.md (Phase 1 ✅, Phase 2 🚧), CLAUDE.md (current phase: Phase 2)
- **Notes:** 11 runs on linkedin-writer plus 10 consecutive `--json` runs (all valid). Three bugs found and fixed in #15, #16, #17. The dropped comment is `commitWithoutFix` (see TESTING.md, Phase 2 eval case 3). Harsh confirmed Phase 1 done on 2026-12-09.

### 2026-12-09 · Review output polish
- **PR:** (branch `fix/review-output-polish`)
- **Changed:** src/review/schema.ts (`DROP_REASONS`, `dropReasons` in `validateReview`, `stripStepPrefix` on `fixSteps`), src/review/index.ts (exports), src/providers/gemini.ts (`ai.comments_dropped` log), tests/review/schema.test.ts, tests/providers/gemini.test.ts
- **Notes:** A run with dropped comments now prints e.g. `WARN ai.comments_dropped code=AI_COMMENTS_DROPPED commitWithoutFix=1`. Steps show once-numbered in the CLI.

### 2026-12-09 · CLI `--model` flag and waiting log
- **PR:** (branch `feature/cli-model-flag`)
- **Changed:** src/cli/args.ts (`--model`, usage), src/cli/index.ts (model override passed to `createProvider`), src/config/schema.ts (`ModelIdSchema` shared), src/config/index.ts (export), src/providers/gemini.ts (`ai.waiting` before each attempt), tests/cli/index.test.ts, tests/providers/gemini.test.ts, README.md
- **Notes:** `node dist/index.js review --base master --model gemini-2.5-flash`. Use it when the default alias is overloaded.

### 2026-12-09 · Fix: Gemini API version
- **PR:** (branch `fix/gemini-api-version`)
- **Changed:** src/config/defaults.ts (`GEMINI_API_VERSION = "v1beta"`), src/providers/gemini.ts (`createGeminiClient` sets `apiVersion`), src/providers/index.ts (export), tests/providers/gemini.test.ts (S6 tests use `createGeminiClient`; new v1beta URL test)
- **Notes:** Found in the first real run (task 1.19): every review failed with a Gemini 404 because the SDK defaulted to `v1`. Rebuild (`npm run build`) before running `dist/index.js` again.

### 2026-12-08 · Task 1.18: CLI
- **PR:** (branch `feature/gemini-provider-cli`, together with 1.15 to 1.17)
- **Added:** src/review/run.ts (`runReview`, `PR_TOO_LARGE_SUMMARY`), src/cli/args.ts (`parseCliArgs`, `USAGE`), src/cli/print.ts (`formatReport`), tests/review/run.test.ts, tests/review/fakeProvider.ts
- **Changed:** src/cli/index.ts (real `runCli(argv, deps)`, async), src/cli/main.ts (top-level await), src/git/show.ts (`findRepoRoot`), src/types.ts (`ReviewReport`, `ReviewStatus`), package.json (`review` script; build banner), README.md (Try it locally), tests/cli/index.test.ts (rewritten)
- **Notes:** `npm run review -- --base main --head HEAD [--json]`. The Action (Phase 3) can call `runReview` directly and post the `ReviewReport`. `dist/index.js` is ~17 MB because ts-morph bundles TypeScript.

### 2026-12-08 · Task 1.17: Line mapping
- **PR:** (branch `feature/gemini-provider-cli`)
- **Added:** src/review/lineMap.ts (`mapCommentLines`, `normalizeQuote`), tests/review/lineMap.test.ts
- **Notes:** Returns `{ inline, notes, stats }`. Notes go into the summary's collapsed section (Phase 3 rendering).

### 2026-12-08 · Task 1.16: Schema + zod
- **PR:** (branch `feature/gemini-provider-cli`)
- **Added:** src/review/schema.ts (`CommentSchema`, `validateReview`, `REVIEW_JSON_SCHEMA`), src/review/index.ts, tests/review/schema.test.ts
- **Changed:** src/types.ts (`FIX_TYPES`, `Comment`, `ReviewResult`), src/config/defaults.ts (`REVIEW_LIMITS`)
- **Removed:** src/review/.gitkeep

### 2026-12-08 · Task 1.15: `ReviewProvider` + Gemini provider
- **PR:** (branch `feature/gemini-provider-cli`)
- **Added:** src/providers/errors.ts (`ProviderError`, `skipReason`), src/providers/gemini.ts (`GeminiProvider`, `createGeminiProvider`, `API_KEY_ENV`), src/providers/index.ts, tests/providers/gemini.test.ts
- **Changed:** src/types.ts (`ReviewProvider`, `ProviderReview`), src/config/defaults.ts (`AI_LIMITS`), package.json (@google/genai ^3)
- **Removed:** src/providers/.gitkeep
- **Notes:** Only src/providers/gemini.ts imports the SDK (A1). Phase 3 must call `core.setSecret` on the key (S6) in the Action entry.

### 2026-12-08 · Task 1.14: Prompt builder
- **PR:** (branch `feature/prompt-builder`)
- **Added:** src/prompt/nonce.ts (`pickNonce`, `randomNonce`, `NonceError`), src/prompt/instructions.ts (`buildSystemPrompt`), src/prompt/render.ts (`renderBatchFile`, `untrustedText`), src/prompt/build.ts (`buildPrompt(input, nonceSource?)`), src/prompt/index.ts, tests/prompt/prompt.test.ts, tests/prompt/__snapshots__/{system,user}.txt
- **Changed:** src/types.ts (`Prompt`)
- **Removed:** src/prompt/.gitkeep
- **Notes:** One `buildPrompt` call per batch. The provider (1.15) sends `system` as the system instruction and `user` as the content; neither is ever logged (S1). The instruction text is in `src/prompt/instructions.ts`; any change to it must update the snapshot and, from Phase 2 on, run `npm run eval` (T4). Summary-only mode (more than 5 batches) is not built here: 1.18 decides what to send.

### 2026-12-08 · Task 1.13: Batching
- **PR:** (branch `feature/batching`)
- **Added:** src/batch/estimate.ts (`charsToTokens`, `estimateFileTokens`), src/batch/split.ts (`splitFileContext`), src/batch/pack.ts (`planBatches`), src/batch/index.ts (`batchContexts` with a log line), src/context/links.ts (`attachLinks`), tests/batch/{helpers,estimate.test,pack.test}.ts, tests/context/links.test.ts
- **Changed:** src/types.ts (`FileContext.linkedFiles`, `BatchFile`, `Batch`, `BatchPlan`), src/context/build.ts, src/context/index.ts, src/config/defaults.ts (`BATCH_ESTIMATE`), tests/context/{signatures,diagnostics}.test.ts (fixture field)
- **Removed:** src/batch/.gitkeep
- **Notes:** Pipeline: `buildContexts` → `attachSignatures` → `attachDiagnostics` → `attachLinks` → `batchContexts(contexts, config.limits)`. Each `BatchFile` has its `context`, `part` (null unless split) and `tokens`. On `summaryOnly`, the review step (1.18 / Phase 2) should ask for a summary only and add "PR too large for full review, consider splitting."

### 2026-12-06 · Task 1.12: Diagnostics
- **PR:** (branch `feature/diagnostics`)
- **Added:** src/context/diagnostics.ts (`attachDiagnostics(reviewProject, contexts)`, pure `selectDiagnostics`, `MISSING_DEPENDENCY_CODES`), tests/context/diagnostics.test.ts
- **Changed:** src/types.ts (`TypeDiagnostic`, `FileContext.diagnostics`), src/context/build.ts, src/context/format.ts (`formatDiagnostic` → `file:line message`), src/config/defaults.ts (`maxDiagnosticsPerFile`, `maxDiagnosticMessageChars`), src/context/index.ts, tests/context/signatures.test.ts (fixture field)
- **Notes:** Pipeline: `buildContexts` → `attachSignatures` → `attachDiagnostics`. Diagnostics never go to logs, only into the prompt (1.14) via `formatDiagnostic`. The prompt should say dependencies are not installed, so the model ignores leftover errors caused by that (e.g. 2304 on RN globals).

### 2026-12-06 · Task 1.11: Signatures via `SymbolResolver`
- **PR:** (branch `feature/signatures`)
- **Added:** src/context/tsMorphResolver.ts (`TsMorphResolver`), src/context/signatures.ts (`findCallSites`, `attachSignatures({ resolver, contexts, changedFiles })`), tests/context/signatures.test.ts
- **Changed:** src/types.ts (`Signature`, `SymbolResolver`, `FileContext.astMatchesHead`, `FileContext.signatures`), src/context/build.ts (sets both new fields), src/context/project.ts (`realPathInsideRepo` exported, accepts absolute paths), src/config/defaults.ts (`CONTEXT_LIMITS.maxSignaturesPerFile`), src/context/index.ts
- **Notes:** Pipeline: `buildContexts` → `attachSignatures` with `new TsMorphResolver(reviewProject)` and **all** changed files (not only reviewable ones). Each `FileContext.signatures` lists `{ name, file, startLine, endLine, text }` for the prompt (1.14).

### 2026-12-06 · Task 1.10: Context builder
- **PR:** (branch `feature/context-builder`)
- **Added:** src/context/blocks.ts (`findEnclosingBlock`, `findImportSpans`), src/context/build.ts (pure `buildFileContext(file, text, sourceFile)`), src/context/format.ts (`labelLine`, `labelHunk`), src/context/load.ts (`buildContexts({ repoDir, headRef, files, reviewProject })`), tests/context/build.test.ts, tests/context/load.test.ts
- **Changed:** src/types.ts (`ContextLine`, `HunkContext`, `Snippet`, `FileContext`), src/config/defaults.ts (`CONTEXT_LIMITS`: 300 / 150 / 30), src/context/project.ts (`addChangedFile` for one path), src/context/index.ts
- **Notes:** `FileContext` = `{ path, status, lineCount, fullFile, hunks[] (kind block/window, blockName, startLine, endLine), imports[], snippets[] }`. Every `ContextLine` has `added`, so the prompt can mark `+` lines. Batching (1.13) can size a file from `snippets` + `imports`, and split an oversized one by `hunks`.

### 2026-12-05 · Task 1.9: ts-morph project loader
- **PR:** (branch `feature/ts-morph-loader`)
- **Added:** src/context/project.ts (`loadProject(repoDir)`, `addChangedFiles(project, paths)`, `isCodeFile`, `DEFAULT_COMPILER_OPTIONS`), src/context/index.ts, tests/context/project.test.ts
- **Changed:** package.json (ts-morph ^28)
- **Removed:** src/context/.gitkeep
- **Notes:** `loadProject` returns `{ project, repoDir, configPath, configProblems }` with no files added. Call `addChangedFiles` with the reviewable paths to get `SourceFile`s for 1.10 to 1.12. Files come from disk, so the head must be checked out. Signature lookup (1.11) must skip declarations whose real path is outside the repo (see P1-32).

### 2026-12-05 · Task 1.8: Layer detection + rule selection
- **PR:** (branch `feature/layer-detection`)
- **Added:** src/rules/imports.ts (pure `extractImports`), src/rules/layers.ts (pure `buildTriggers`, `detectLayers`, `selectRules`), src/rules/select.ts (`selectRulesForChanges({ repoDir, headRef, files, rules, config })`), tests/rules/imports.test.ts, tests/rules/layers.test.ts, tests/rules/select.test.ts
- **Changed:** src/config/defaults.ts (`BUILT_IN_LAYER_TRIGGERS`), src/rules/index.ts (exports)
- **Notes:** Pass the reviewable files from the skip list and all rules from `loadRules`. It returns `{ layers, rules }`: `layers` (GENERAL always included) feeds the summary "Touches: ..." line and the critic's off-topic check (Phase 2); `rules` goes into the prompt (1.14). Each file is read once at head here. The context builder (1.10) may want to share that read.

### 2026-12-05 · Task 1.7: Rules parser + validator
- **PR:** (branch `feature/rules-parser`)
- **Added:** src/rules/parse.ts (pure `parseRules`, `activeRules`, `RulesError`), src/rules/load.ts (`loadRules({ repoDir, baseRef, path })`), src/rules/index.ts, tests/rules/parse.test.ts, tests/rules/load.test.ts
- **Changed:** src/types.ts (`Rule`, `RuleStatus`, `RULE_STATUSES`, `LAYER_PREFIX`)
- **Removed:** src/rules/.gitkeep
- **Notes:** `loadRules` returns all rules including retired ones; use `activeRules()` before selection (1.8) and the prompt (1.14). `Rule.detect` is the keyword list for layer detection. `Rule.body` is the explanation and examples, with HTML comments removed. Pass `config.rulesFile` as `path`.

### 2026-12-05 · Task 1.6: `.env` detector
- **PR:** (branch `feature/env-detector`)
- **Added:** src/filter/env.ts (pure `isEnvFile`, `isEnvTemplate`, `detectEnvFiles`), tests/filter/env.test.ts, tests/filter/envNoRead.test.ts (S5), tests/git/envFiles.test.ts
- **Changed:** src/git/diff.ts (`.env*` excluded from both diff runs; new `getEnvFileChanges`), src/filter/index.ts (`findEnvFiles({ repoDir, baseRef, headRef })`), src/filter/skipList.ts (`.env*` path → `env-file`), src/types.ts (`SEVERITIES`, `Severity`, `FileFinding`, `env-file` skip reason), src/config/defaults.ts (`ENV_TEMPLATE_SUFFIXES`), tests/filter/skipList.test.ts
- **Notes:** `getChangedFiles` no longer returns `.env*` files at all. Call `findEnvFiles` alongside it: it returns `findings` (BLOCKERs to show in output) and `skipped` (to list in the summary). The CLI (1.18) must print `FileFinding`s next to model comments. Phase 3 posts them as file-level review comments.

### 2026-12-05 · Task 1.5: Skip list
- **PR:** (branch `feature/skip-list`)
- **Added:** src/filter/skipList.ts (pure `applySkipList`), src/filter/index.ts (`filterChangedFiles({ repoDir, baseRef, files, config })`), src/git/attributes.ts (`getGeneratedPaths`, `parseCheckAttr`), tests/filter/skipList.test.ts, tests/filter/index.test.ts, tests/git/attributes.test.ts
- **Changed:** src/types.ts (`SkipReason`, `SkippedFile`, `FilterResult`), src/config/defaults.ts (`BUILT_IN_SKIP_GLOBS`, `ALWAYS_REVIEW_GLOBS`), src/git/run.ts (`runGitWithInput` for `--stdin`; `runGit` uses it), package.json (picomatch ^4, @types/picomatch ^4)
- **Removed:** src/filter/.gitkeep
- **Notes:** `FilterResult` = `{ reviewable: ChangedFile[], skipped: { path, reason }[] }`, in diff order. Every file in `reviewable` has at least one `+` line and is not binary. The `.env` detector (1.6) should run on the full `ChangedFile[]` list, not on `reviewable`, and `.env*` files must also be kept out of `reviewable`.

### 2026-12-04 · Task 1.4: Diff runner + hunk parser
- **PR:** (branch `feature/diff-parser`)
- **Added:** src/git/run.ts (`runGit`, `GitError`), src/git/parse.ts (pure: `parseNameStatus`, `splitPatchByFile`, `parseFileBlock`, `buildChangedFiles`), src/git/diff.ts (`getChangedFiles(repoDir, base, head)`), tests/git/parse.test.ts, tests/git/diff.test.ts
- **Changed:** src/types.ts (`FileStatus`, `DiffLine`, `Hunk`, `ChangedFile`), src/git/show.ts (uses shared `runGit`), tests/helpers/tempRepo.ts (`write` accepts binary)
- **Removed:** src/git/.gitkeep
- **Notes:** `ChangedFile` has `path`, `oldPath?` (renames), `status`, `binary`, `hunks[]` (each with `added`/`removed` `{line, text}`), and `addedLines: Set<number>`. Binary, mode-only and empty files have no hunks, and the skip list (1.5) decides what to do with them. Deleted files are listed with no `+` lines. Submodules are ignored.

### 2026-12-04 · Task 1.3: Config loader
- **PR:** (branch `feature/config-loader`)
- **Added:** src/types.ts (`LAYERS`, `DATA_POLICIES`), src/config/{defaults,schema,load,index}.ts, src/git/show.ts (`resolveCommit`, `readFileAtRef`), tests/config/load.test.ts, tests/git/show.test.ts, tests/helpers/tempRepo.ts
- **Changed:** package.json (dependencies: zod ^4.6.7, yaml ^2.9.1)
- **Removed:** src/config/.gitkeep, src/git/.gitkeep
- **Notes:** `loadConfig({ repoDir, baseRef })` reads `.github/sameeksha.yml` from the base ref only; missing file = `DEFAULT_CONFIG`. `parseConfig(text)` is the pure part. All limits live in `src/config/defaults.ts`; later tasks add their limits there. `readFileAtRef` is reused by task 1.7 to read `ai-rules.md` from base. `tests/helpers/tempRepo.ts` creates throwaway repos for any git test.

### 2026-12-04 · Task 1.2: Logging wrapper
- **PR:** (branch `feature/log-wrapper`)
- **Added:** src/log/index.ts, tests/log/index.test.ts
- **Removed:** src/log/.gitkeep
- **Notes:** Use `log.info(event, fields)`, `log.warn(event, fields, "CODE")`, `log.error(event, caughtError, fields)`. Event = literal `dotted.name`, fields = numbers only, code = literal `UPPER_SNAKE`. Errors are reduced to `{ code, status }` via `reduceError`. Output goes to stderr as `[sameeksha] WARN ai.request code=AI_TIMEOUT attempt=2 ms=3000`. Tests inject a sink with `createLogger(sink)`. Phase 3 can pass a sink that calls `@actions/core`.

### 2026-12-04 · Task 1.1: Scaffold
- **PR:** (see branch `chore/scaffold`)
- **Added:** package.json, package-lock.json, tsconfig.json, vitest.config.ts, eslint.config.js, .prettierrc.json, .prettierignore, src/cli/index.ts, src/cli/main.ts, tests/cli/index.test.ts, src/<module>/.gitkeep for every folder in CLAUDE.md §7
- **Changed:** .gitignore (node_modules, dist, coverage, logs, .env*)
- **Notes:** `npm run lint` = tsc --noEmit + eslint + prettier --check. Build bundles src/cli/main.ts → dist/index.js (ESM, node24); dist/ is gitignored for now, Phase 3 must decide whether to commit it for the Action. `runCli` is a placeholder until 1.18. Remove each .gitkeep once its folder has real code.
