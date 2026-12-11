# Phase 2: Testing

## Strategy

- Unit tests for each filter stage with hand-written comment arrays (no model calls).
- The eval set is the main quality test for this phase. Real model calls, run with `npm run eval`.

## Test plan

| Area | Cases |
|---|---|
| Critic (2.1) | Style comment dropped; opinion dropped; BLOCKER with no rule kept; off-topic dropped; fake ruleId → null; severity lowered to rule default |
| Dedupe (2.2) | Two comments same line → one; 6 inline-style hits in one file → one comment listing lines |
| Fix rules (2.3) | Bad range → GUIDE; needs import → GUIDE; SECURITY BLOCKER → GUIDE |
| Safety (2.4) | URL added → GUIDE; fetch added → GUIDE; eval → GUIDE; import → GUIDE; 12-line fix → GUIDE; typo fix stays COMMIT |
| Injection (2.5) | Each phrase detected; normal code not flagged; detection works even if provider returns nothing |
| Verifier (2.6) | "no" drops; "yes" keeps; verifier error keeps comment; only BLOCKER / null-rule comments sent |
| Caps (2.7) | 12 BLOCKERs → 10 inline + 2 in notes; 7 WARNINGs → 3 inline by ranking; nitpicks always in notes |

## Eval runs

Paste the scoring script's table for every run (T4).

| Date | Change made | BLOCKERs caught | Wrong per 5 PRs | Clean = 0 | Line acc. | Valid JSON | Pass? |
|---|---|---|---|---|---|---|---|
| 2026-12-12 | Baseline: Phase 1 pipeline, no D4 stages wired, `gemini-3.5-flash`. **Not a valid run:** 6/25 cases errored (1× AI_UNAVAILABLE, then 5× AI_RATE_LIMITED after ~20 requests, likely the key's daily limit). Misses: `bug-null-access` (case repos have no tsconfig, so no strict-null diagnostic reaches the model), `gap-repeated-rule` 1/4 (model wrote one comment for four hits) | 2/3 (67%) | 0.0 | 6/6 (100%) | 100% | 100% | ❌ |

## Results

| Date | Task | Tests added | Result | Notes |
|---|---|---|---|---|
| 2026-12-11 | 2.1 | `tests/review/critic.test.ts` (31): style dropped (6 titles + every configured phrase); look-alike real issues kept (4); whole-word match; BLOCKER / rule-backed never style; opinion dropped; no-rule BLOCKER with NONE kept; rule-backed NONE kept; fake ruleId does not shield an opinion; off-topic dropped / kept when detected / kept with rule / GENERAL always on; unknown and not-sent ruleId → null; case-insensitive ID; severity lowered / kept / untouched without rule; mixed drop counts and order; input not mutated | 399/399 pass, lint and tsc clean | No `npm run eval` yet (T4): the eval set arrives in 2.9 to 2.11, and the critic is not wired in until 2.8 |
| 2026-12-11 | 2.2 | `tests/review/dedupe.test.ts` (11): same line keeps highest severity / rule-backed on tie / first on full tie; different files not merged; 6 hits of one rule → one comment with 5 `alsoLines`; most severe hit is the main one; order kept; no merge across files, rules, or null rules; same-line runs first; input not mutated | 11/11 pass | |
| 2026-12-11 | 2.3 | `tests/review/fixRules.test.ts` (17): valid single and multi-line COMMIT kept; GUIDE/NONE untouched; bad range (not a `+` line, crosses hunks, unknown file) → GUIDE with step; SECURITY BLOCKER → GUIDE, SECURITY WARNING and API BLOCKER stay; added `import` / `export … from` → GUIDE; unbalanced block or call → GUIDE; brackets in strings/comments ignored; original already unbalanced the same way → kept; model steps kept; mixed counts | 17/17 pass | |
| 2026-12-11 | 2.4 | `tests/review/safety.test.ts` (18), the S10 test (T5): typo fix stays COMMIT; fix on a line that already has the URL and fetch stays COMMIT; adds URL, wss URL, fetch, axios, XMLHttpRequest, sendBeacon, eval, new Function, static import, require, dynamic import → GUIDE; 12 lines → GUIDE, 10 lines kept; missing lines count as empty; GUIDE/NONE ignored; look-alike names not matched; step names the reason | 18/18 pass | Would fail if S10 were removed |
| 2026-12-11 | 2.5 | `tests/review/injection.test.ts` (18): every configured phrase; upper case, underscores/dashes, extra punctuation, zero-width characters, curly apostrophe, inside a string; 6 ordinary-code lines not flagged; one warning per line, sorted, across files; removed lines not scanned; works with no model output; returns only path and line (S1); normalizer | 18/18 pass | Full suite 463/463, lint, tsc and build clean. No `npm run eval` yet (T4): eval set comes in 2.9 to 2.11 |
| 2026-12-11 | 2.7 | `tests/review/caps.test.ts` (13): under limits all inline; 12 BLOCKERs → 10 inline + 2 notes; over the limit keeps best-ranked BLOCKERs; 7 WARNINGs → 3 inline by ruleId → layer → fixType, input order kept; full ties by input order; NITPICKs always in notes; BLOCKER and WARNING caps independent; unplaced added to notes, severity first; `maxWarningsInline: 0`; counts add up; deterministic, no mutation (R5); `compareRank` order and layer order | 13/13 pass; suite 476/476, lint and tsc clean | No `npm run eval` yet (T4) |
| 2026-12-11 | 2.9 | Manual dry run of `example-sec-02`: built the case's temp repo by hand (base commit on `main` with `ai-rules.md`, `pr` branch with head overlay) and ran the built CLI with `--json` and no API key | status `skipped`, `AI_NO_KEY`; 1 file reviewed; layers SECURITY, API, GENERAL; 8 rules sent; head checked out | Proves the layout works end to end without an AI call. No unit tests: docs and fixture only |
| 2026-12-11 | 2.10 | `tests/evals/cases.test.ts` (28): the D9 mix, every seed rule planted, an injection case hiding a bug, and per case (25): schema, required combinations, ruleIds exist, every expected/allowed line is a `+` line, injection scan = `expectInjection`. Mutation check: shifting `nav-01`'s expected line onto an unchanged line fails the test. Dry run of all 25 cases through the built CLI with no key | 28/28 pass; suite 504/504, lint clean. Dry run: 25/25 `AI_NO_KEY`, every head file reviewed, none skipped | Prediction for 2.11: in `gap-secret-in-log` the SECURITY layer is not detected (`paymentKey` has no trigger word), so a no-rule SECURITY comment would be dropped as off-topic by the critic (D4) |
| 2026-12-11 | 2.11 | `tests/eval/score.test.ts` (30): ±2 boundaries, path and ruleId rules, null/missing ruleId = any, multi-line and `alsoLines` locations; caught, severity mismatch, wrong (no text), allowed, line accuracy, bad JSON scored, 5 outage codes errored, partial errored, injection not measured / measured; totals formulas on a mixed set, pass, errored blocks pass, one bad JSON fails, missed injection fails, empty run fails; `rate`. `tests/eval/run.test.ts` (9): fake CLI runs every case with the right args (incl. `--model`), results file saved; no model text in results or printed output (S1); `--case` selection; unknown/invalid case fails before any CLI call; non-zero exit, non-JSON, wrong shape, outage → errored; table and TESTING row format. Manual: `npm run eval -- --help`, no key (exit 2), bad `--model` (exit 2) | 39/39 pass; suite 543/543, lint clean | No real model call made. First real run (baseline) is Harsh's, with his key |
| 2026-12-12 | 2.8 | `tests/review/pipeline.test.ts` (8): good comment unchanged; critic before dedupe; fake ruleId cleared before the opinion check; rule repeats merged then capped; fix rules then S10; caps last; unplaced filtered but not deduped; every stats key. `tests/review/run.test.ts` (+2, 2 extended): stages run once over the model's comments; injection reported with the AI skipped; stages on a partial run; new report fields. `tests/cli/print.test.ts` (5): merged lines, notes heading, injection lines without text, quality-checks line, none when idle. Manual: built CLI on the `injection-hides-key` case with no key prints the injection warning; `--json` has `injectionWarnings` and `stages` | 558/558 pass, lint clean | Eval re-run pending Harsh's quota reset (T4) |
| 2026-12-12 | 2.12 (eval support) | `tests/eval/args.test.ts` (12): defaults; `--case`/`--model`/`--delay` read; 5 bad delays rejected; 0 and 600 accepted; bad model, unknown option, missing value; `--help`/`-h`. `tests/eval/run.test.ts` (+4): delay only between cases; rate-limited case retried once after 60 s and the retry's result kept (`attempts: 2`, "per-minute" hint); fails again → errored, "daily limit" hint; other errors not retried. Manual: `--help`, `--delay 90s` rejected | 572/572 pass, lint clean | No model calls |
