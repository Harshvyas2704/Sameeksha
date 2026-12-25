# Phase 2: Quality · Changelog

Append one entry per task, newest at the top. Keep it factual: what changed and where.

## Template

```md
### YYYY-MM-DD · Task 2.X: <task name>
- **PR:** #<number>
- **Added:** src/..., tests/...
- **Changed:** ...
- **Removed:** ...
- **Notes:** anything the next task should know
```

---

<!-- entries below -->

### 2026-12-14 · Task 2.12: Tuning round 2
- **PR:** #<number>
- **Added:** `evals/results/2026-12-13-2346-11.json` (round 1 result, schema v1); tests for `--resume` and per-case saving.
- **Changed:**
  - `src/review/critic.ts`: a no-rule BLOCKER is no longer dropped as off-topic (P2-18); `docs/DECISIONS.md` D4 updated (approved by Harsh).
  - `src/eval/run.ts`: results file v2 (commit, dirty flag, planned cases, `fullSet`, `complete`, sessions), saved after every case; `resumeFile` re-runs errored/missing cases into the same file with the checks in P2-19; `pass` only when complete.
  - `src/eval/args.ts`: `--resume <file>`, refused with `--case` or `--model`.
  - `src/eval/main.ts`: reads the commit and dirty flag with git; prints `INCOMPLETE` and the exact `--resume` command when cases are missing; marks a `--case` run as not counting.
  - `tests/review/critic.test.ts`, `tests/eval/run.test.ts`, `tests/eval/args.test.ts`, `evals/README.md`.
- **Notes:** Round 2 needs a full run (T4), split over two days: day 1 `npm run eval -- --model gemini-3.5-flash --delay 60`, day 2 the `--resume` command it prints. Commit first: a dirty tree cannot be resumed.

### 2026-12-13 · Task 2.12: Tuning round 1
- **PR:** #27
- **Changed:**
  - `src/prompt/instructions.ts`: one line under "Where comments go": *If the same problem appears on several "+" lines, report each of those lines as its own comment. Sameeksha merges them into one comment.* (approved by Harsh).
  - `src/context/diagnostics.ts`: TS7006 and TS7031 (implicit any) added to the dropped codes (approved by Harsh, P2-17).
  - `evals/cases/*/base/tsconfig.json`: a strict tsconfig in all 25 cases.
  - `tests/prompt/__snapshots__/system.txt` (+1 line), `tests/context/diagnostics.test.ts` (fixture with a FlatList callback; new pure test), `tests/evals/cases.test.ts` (every case has a strict tsconfig), `evals/README.md`.
- **Notes:** Measured without AI calls: compiler hints sent per case went from 1 (`bug-missing-await`) to 2 (+ `bug-null-access`: TS18048 'user.address' is possibly 'undefined'), with 0 noise; with the tsconfig but without the new filter, 7 cases got 13 implicit-any errors. Needs a full eval run (T4).

### 2026-12-12 · Eval: rate-limit handling (supports 2.12)
- **PR:** #26
- **Added:** `src/eval/args.ts` (`parseEvalArgs`, `EVAL_USAGE`, new `--delay <seconds>`); `tests/eval/args.test.ts` (12); 4 rate-limit tests in `tests/eval/run.test.ts`.
- **Changed:** `src/eval/run.ts` (waits `delaySeconds` between cases; retries a case that ends with `AI_RATE_LIMITED` once after 60 s; `EvalDeps.sleep`); `src/eval/score.ts` (`CaseScore.attempts`); `src/eval/format.ts` (`formatRetries`: says whether retries recovered); `src/eval/main.ts` (uses `parseEvalArgs`); `src/config/defaults.ts` (`EVAL.rateLimitRetryMs`, `EVAL.maxDelaySeconds`); `evals/README.md`.
- **Notes:** No extra AI calls on a normal run; a retry costs one call only after a 429. Nothing sent to the AI changed.

### 2026-12-12 · Task 2.8: Pipeline wiring
- **PR:** #25
- **Added:** `src/review/pipeline.ts` (`refineComments`: critic → dedupe → fix rules → safety → [verifier slot] → caps, with `PipelineStats`); `tests/review/pipeline.test.ts` (8), `tests/cli/print.test.ts` (5, the printer had no tests before); 2 new tests in `tests/review/run.test.ts`; baseline eval result `evals/results/2026-12-12-0001-02.json`.
- **Changed:** `src/review/run.ts` (collects every batch's comments, refines them once, also for partial runs; runs the injection scan on reviewable files before the AI call; logs one line per stage); `src/types.ts` (`ReviewReport.injectionWarnings`, `ReviewReport.stages`, `notes` now = D4 summary notes); `src/cli/print.ts` (injection section, "Same issue on lines …", "More findings" heading, "Quality checks" line); `src/eval/main.ts` (TESTING row uses the local date, not UTC); `src/eval/format.ts`, `src/eval/score.ts` (wording); `tests/cli/index.test.ts` (fixture had no fix, so the critic now drops it as an opinion).
- **Notes:** Task 2.6 (verifier) plugs into the marked slot in `refineComments`, before caps. The eval now measures injection, since every report has `injectionWarnings`.

### 2026-12-11 · Task 2.11: Scoring script (`npm run eval`)
- **PR:** #24
- **Added:** `src/eval/` with `caseFile.ts` (zod `CaseSchema`, `listCaseIds`, `loadCase`), `buildCase.ts` (temp case repo), `score.ts` (report subset schema, matching, `scoreCase`, `totalsOf`), `format.ts` (score table, per-case misses/wrong, TESTING.md row), `run.ts` (`runEval` with injected CLI) and `main.ts` (entry); tests `tests/eval/score.test.ts` (30) and `tests/eval/run.test.ts` (9). `npm run eval` script; `EVAL` constants in `src/config/defaults.ts`.
- **Changed:** `tests/evals/cases.test.ts` now uses the shared schema and builder; `evals/README.md` (usage, result file name, errored codes); root `README.md` (command); CHANGELOG PR numbers for #22 and #23.
- **Notes:** Injection scoring shows "not measured" until 2.8 puts `injectionWarnings` on the JSON report (the field name the scorer reads). The first real run measures the Phase 1 pipeline, since the critic, dedupe, fix rules, safety and caps are not wired in yet: record it as the baseline.

### 2026-12-11 · Task 2.10: Write the eval cases
- **PR:** #23
- **Added:** 24 cases in `evals/cases/` (25 with the renamed example): one planted-rule case per seed rule (8), 3 planted bugs with no rule (GEN-01 removed from their rules), 6 clean, 3 style-only, 2 injection (one hiding a SEC-01 key), 3 Phase 1 gaps (secret in a log line, one rule broken 4 times in a file, missing await across 2 linked files). `tests/evals/cases.test.ts` (28 tests) guards the set.
- **Changed:** `evals/cases/example-sec-02` → `evals/cases/sec-02-token-asyncstorage`; `evals/README.md` (link, guard-test note).
- **Notes for 2.11:** `tests/evals/cases.test.ts` has a zod `CaseSchema` and a `buildCase` that follow the README; move both into shared code for the scoring script rather than writing them again. No typo cases, at Harsh's request (no tokens spent on typos). 5 expected BLOCKERs in the set, so "≥ 80% caught" allows one miss.

### 2026-12-11 · Task 2.9: Eval case format
- **PR:** #22
- **Added:** `evals/cases/example-sec-02/` (case.json, ai-rules.md, base/ and head/ `src/screens/Login.tsx`).
- **Changed:** `evals/README.md`: full case format (fields, types, required combinations), how a case runs, matching rules (±2 lines, `startLine..line` and `alsoLines` count, ruleId must match when given), score formulas, AI-error handling, result file contents. `docs/phases/phase-2-quality/CHANGELOG.md`: PR numbers for #20 and #21.
- **Notes for 2.10 / 2.11:** Validate `case.json` with zod in the scoring script. `expectInjection` needs the injection warnings on the JSON report, which task 2.8 adds; until then injection scoring can't run. The CLI reviews its working directory, so the script must run it with `cwd` set to the temp repo.

### 2026-12-11 · Task 2.7: Caps and ranking
- **PR:** #21
- **Added:** `src/review/caps.ts` (`applyCaps`, `compareRank`), `tests/review/caps.test.ts` (13 tests).
- **Changed:** `src/review/index.ts` (exports).
- **Notes for 2.8:** Call `applyCaps(comments, unplacedNotes, config.limits)` last. Its `inline` replaces `report.comments`, and its `summaryNotes` replaces `report.notes` (rename or keep the field when wiring). `stats` holds numbers only, safe to log. Task 2.6 (verifier) is still open; it was deferred until the eval set exists.

### 2026-12-11 · Tasks 2.2 to 2.5: Dedupe, fix-type rules, COMMIT safety, injection scan
- **PR:** #20 (same branch and PR as 2.1, at Harsh's request)
- **Added:** `src/review/dedupe.ts` (`dedupeComments`), `src/review/fixRules.ts` (`applyFixRules`), `src/review/safety.ts` (`checkCommitSafety`, S10), `src/review/injection.ts` (`scanForInjection`), `src/review/fixes.ts` (shared helpers); tests `dedupe` (11), `fixRules` (17), `safety` (18), `injection` (18), plus `tests/review/fixtures.ts`.
- **Changed:** `src/types.ts` (`SEVERITY_RANK`, `Comment.alsoLines`, `InjectionWarning`), `src/config/defaults.ts` (`COMMIT_SAFETY`, `INJECTION_PHRASES`), `src/review/critic.ts` (uses the shared `SEVERITY_RANK`), `src/review/index.ts` (exports), `tests/review/critic.test.ts` (uses the shared fixtures).
- **Notes for 2.8:** Run order: critic → dedupe → fix rules → safety, each taking and returning plain comments with counts by fixed reason names (safe to log, S1). `applyFixRules` and `checkCommitSafety` need the reviewable `ChangedFile[]`. `scanForInjection(reviewable)` runs on the diff, even when the AI is skipped; its warnings need a place on `ReviewReport` and in the CLI output. The CLI and Phase 3 renderer should show `alsoLines`.

### 2026-12-11 · Task 2.1: Critic filter, code checks
- **PR:** #20
- **Added:** `src/review/critic.ts` (`criticFilter`, `CRITIC_DROPS`), `tests/review/critic.test.ts` (31 tests).
- **Changed:** `src/config/defaults.ts` (`STYLE_TITLE_PHRASES`), `src/review/index.ts` (exports).
- **Notes:** Pure function, not yet called by `runReview`; task 2.8 wires it after line mapping and should run it on both `comments` and `notes`, passing `selection.rules` and `selection.layers`. It returns drop counts by reason (`style`, `opinion`, `offTopic`) plus `unknownRules` and `severityLowered`, all safe to log as numbers (S1). D4 drops a no-rule BLOCKER on an undetected layer as off-topic; watch for this in the eval (2.12).
