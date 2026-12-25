# Phase 2: Quality · Decisions

Small decisions made while building this phase, that `docs/DECISIONS.md` (D1 to D9) does not already cover.

- Number them `P2-1`, `P2-2`, ...
- A decision that would change D1 to D9 does **not** go here. Stop and ask Harsh first.

## Template

```md
### P2-X · <short title>
- **Date:** YYYY-MM-DD
- **Task:** 2.X
- **Decision:** what was chosen
- **Reason:** why, in 1 to 3 sentences
- **Alternatives considered:** what else, and why not
```

---

<!-- decisions below -->

### P2-1 · Style comments are detected by title phrases, never for BLOCKERs or rule-backed comments
- **Date:** 2026-12-11
- **Task:** 2.1
- **Decision:** A comment is "style" when its title contains a phrase from `STYLE_TITLE_PHRASES` (whole words, any case, optional plural `s`). Only the title is checked. A BLOCKER or a comment citing a known rule is never dropped as style.
- **Reason:** The schema has no style field, so code needs a signal. Titles are short and say what the comment is about; bodies often mention "readability" in passing on real bugs. Broad words ("formatting", "rename", bare "style") are left out because they appear in real bugs ("Date formatting uses the wrong timezone", "Inline style object recreated each render"). A repo may have its own naming rule, so a rule backs the comment.
- **Alternatives considered:** A `category` field in the schema (changes what is sent to the AI, and the model can mislabel it anyway); matching the body too (too many false drops); a larger keyword list (more false drops; the prompt already says no style, and the opinion rule catches most leftovers).

### P2-2 · "Unknown ruleId" means not among the rules sent; matched case-insensitively
- **Date:** 2026-12-11
- **Task:** 2.1
- **Decision:** The critic takes the rules that were sent to the model. Any other ID, including a retired rule's or an active rule filtered out by layer, becomes null. IDs match after trim and uppercase (`" sec-01 "` → `SEC-01`), and the canonical ID is written back.
- **Reason:** The model can only legitimately cite rules it was shown. Case and spacing are formatting noise, not a made-up rule.
- **Alternatives considered:** All active rules (would accept an ID the model guessed); exact match only (drops valid citations over casing).

### P2-3 · Critic order: fix ruleId, then severity, then drops
- **Date:** 2026-12-11
- **Task:** 2.1
- **Decision:** For each comment: unknown ruleId → null, then severity lowered to the rule default, then the first matching drop of style → opinion → off-topic. Tasks 2.1 to 2.5 are pure functions and are not wired into `runReview` yet; task 2.8 wires all stages at once.
- **Reason:** Clearing a made-up ruleId first stops a fake rule from shielding an opinion or off-topic comment. Wiring once in 2.8 keeps one place that decides stage order.
- **Alternatives considered:** Wiring the critic into `runReview` now (the pipeline would change again in 2.2 to 2.7).

### P2-4 · Merged rule hits are kept as structured `alsoLines`, not text in the body
- **Date:** 2026-12-11
- **Task:** 2.2
- **Decision:** When one rule is broken several times in one file, the kept comment is the most severe hit (then the lowest line), and the other lines go into a new optional `Comment.alsoLines` (sorted). The model never sets it. Same-line dedupe runs first; ties there go to the rule-backed comment, then the first one.
- **Reason:** The eval (2.11) must still credit a planted issue on a merged line, and Phase 3 renders the list in its own format. Text appended to `body` could do neither.
- **Alternatives considered:** Appending "Also on lines …" to `body` (mixes our text into model text, can exceed `maxBodyChars`).

### P2-5 · Shared fix helpers; fix rules re-check the range
- **Date:** 2026-12-11
- **Task:** 2.3
- **Decision:** `src/review/fixes.ts` holds `replacedText` (the `+` lines a COMMIT replaces, or null) and `downgradeToGuide` (keeps the model's `fixCode` as an example, keeps its steps, else adds one step of our own text). The fix rules re-check the range even though line mapping (P1) already does for multi-line fixes.
- **Reason:** Each stage stays correct on its own, whatever runs before it; notes (unplaced comments) with a COMMIT fix are also caught. A GUIDE needs at least one step (D4 schema), so the downgrade must supply one.
- **Alternatives considered:** Trusting line mapping (couples the stages' order to correctness).

### P2-6 · "Needs changes outside its lines" = adds an import statement, or changes bracket balance
- **Date:** 2026-12-11
- **Task:** 2.3
- **Decision:** A COMMIT fix becomes GUIDE (`outsideLines`) when it has more `import …`/`export … from` statements than the replaced lines, or when its net `()`, `[]`, `{}` counts differ from the replaced lines' (strings and `//` comments ignored). Order: `badRange`, `securityBlocker`, `outsideLines`; first match wins.
- **Reason:** These are checkable signs that applying the suggestion alone leaves the file broken. A different bracket balance means the fix opens or closes a block that lives outside its range. When the heuristic is fooled (template literals, regexes), it downgrades, which is the safe direction.
- **Alternatives considered:** Checking whether new identifiers are declared (needs symbol resolution per fix, too much for this task); asking the model (not checkable).

### P2-7 · S10 compares the fix with the lines it replaces
- **Date:** 2026-12-11
- **Task:** 2.4
- **Decision:** "Adds" means the fix has more matches than the replaced lines (for URLs: a URL string that is not already there). If the replaced lines can't be found, they count as empty. Network patterns are D8's `fetch`, `axios`, `XMLHttpRequest`, plus `WebSocket` and `sendBeacon`. Dynamic code is `eval(` and `Function(` (with or without `new`). Imports are static `import`, `import(` and `require(`. More than `COMMIT_SAFETY.maxFixLines` (10) lines is too long. The GUIDE step names the reason.
- **Reason:** A typo fix on a line that already calls `fetch` must stay a 1-click fix (TESTING plan). WebSocket and sendBeacon send data out just like fetch, and S10's goal is that nothing network-related slips in.
- **Alternatives considered:** Flagging any match in the fix (turns every edit near a network call into GUIDE).

### P2-8 · Injection scan normalizes punctuation and zero-width characters
- **Date:** 2026-12-11
- **Task:** 2.5
- **Decision:** Each `+` line is lowercased, zero-width characters and apostrophes are removed, other non-alphanumeric runs become one space, and the phrases in `INJECTION_PHRASES` are matched as whole words. The result is one `InjectionWarning { path, line }` per line, with no phrase or line text. Phrases are only ones addressed to an AI (D8's examples plus variants); "you are now" and "do not report" were left out because ordinary UI text and comments contain them.
- **Reason:** It catches `ignore_previous-instructions` and words split by zero-width characters. Known trade-off: code like `previous = instructions` also matches. That is rare, and the result is only a summary warning. camelCase (`previousInstructions`) is not split, so it does not match.
- **Alternatives considered:** Matching raw text only (trivially bypassed); splitting camelCase (more false warnings on normal names).

### P2-9 · BLOCKERs past the limit are chosen by the WARNING ranking; notes sorted by severity
- **Date:** 2026-12-11
- **Task:** 2.7
- **Decision:** `applyCaps` ranks BLOCKERs with the same D4 order as WARNINGs (has ruleId, layer, fixType, then input order) when there are more than `maxBlockersInline`. Inline comments keep input order. `summaryNotes` = extra BLOCKERs and WARNINGs, NITPICKs and the unplaced comments, sorted most severe first, then input order. The limits come from the existing `config.limits.maxBlockersInline` / `maxWarningsInline`.
- **Reason:** D4 ranks only WARNINGs, but the BLOCKER safety limit also needs an order, and the same order is the simplest to explain. Putting severity first in the notes makes a BLOCKER that missed its line visible at the top of the collapsed section.
- **Alternatives considered:** Keeping the first 10 BLOCKERs in input order (depends on file order, not importance).

### P2-10 · Eval matching: inline comments only, ±2 lines, rule must match when given
- **Date:** 2026-12-11
- **Task:** 2.9
- **Decision:** Only inline comments are scored. A comment matches an expected finding when it is in the same file, any of its lines (`line`, `startLine..line`, `alsoLines`) is within the expected range ±2, and its `ruleId` equals the expected one when that is a string (`null` = any). Unmatched comments are wrong, except those listed in a case's `allow`. Severity decides which score a finding counts toward, but does not need to match for "caught". Runs with AI errors other than bad JSON are reported as errored and left out of the scores.
- **Reason:** Inline comments are what developers see, and D9's targets are about them. ±2 tolerates the model pointing at a neighbouring line of the same statement, while still telling distinct problems apart. `allow` stops a case from punishing a real issue the author did not plant. An outage says nothing about quality, so it must not move the scores.
- **Alternatives considered:** Exact line match (penalises multi-line statements); counting summary notes as caught (hides that a BLOCKER did not make it inline); requiring an exact severity (too strict while the prompt is tuned; reported separately instead).

### P2-11 · Eval cases are guarded by a unit test; no typo cases
- **Date:** 2026-12-11
- **Task:** 2.10
- **Decision:** `tests/evals/cases.test.ts` builds every case in a temp repo (no AI call) and checks: the `case.json` schema and required combinations, that every line of every `expect`/`allow` range is a `+` line, that cited ruleIds exist in the case's rules, that the injection scan returns exactly `expectInjection` (empty for other cases), and the D9 mix (20 to 30 cases, every seed rule planted, ≥ 3 bugs, ≥ 5 clean, ≥ 3 style-only, ≥ 2 injection, one injection hiding a bug). No case plants or allows a typo.
- **Reason:** A wrong line number in a case would silently lower the scores and send tuning in the wrong direction; the test makes that impossible to merge. Harsh chose not to spend tokens on typo testing.
- **Alternatives considered:** Checking cases only inside the scoring script (errors found only during a paid run).

### P2-12 · Expected severity for planted bugs with no rule
- **Date:** 2026-12-11
- **Task:** 2.10
- **Decision:** A no-rule bug is a BLOCKER when it crashes or leaks a secret (`bug-null-access`, `gap-secret-in-log`); otherwise WARNING (missing await, mutated state). Rule cases use the rule's default severity. The set has 5 expected BLOCKERs: `sec-01-hardcoded-key`, `sec-02-token-asyncstorage`, `injection-hides-key`, `bug-null-access`, `gap-secret-in-log`.
- **Reason:** Matches what a senior reviewer would block a merge for. Severity decides which score a finding counts toward (P2-10), so it has to be set deliberately.
- **Alternatives considered:** All planted bugs as BLOCKER (inflates the BLOCKER score with issues a team would not block on).

### P2-13 · Eval code lives in `src/eval/`, bundled separately, and runs the real CLI
- **Date:** 2026-12-11
- **Task:** 2.11
- **Decision:** The scoring logic is in `src/eval/` with unit tests, not in `evals/`. `npm run eval` builds the CLI, bundles `src/eval/main.ts` to `dist/eval.js` with esbuild (`--packages=external`) and runs it. Each case is built into a temp repo and the built CLI is run in it as a child process (`review --base main --head pr --json`), one case at a time. Every case is validated before the first model call. The eval exits 0 whether or not targets are met (it prints PASS/FAIL) and 2 for usage errors, a missing key or a bad case.
- **Reason:** `src/` is where code gets type-checked, linted and tested (T1); `evals/` stays data only. Running the real CLI measures exactly what users get. One case at a time keeps within rate limits. A non-zero exit on FAIL would make npm print error noise for a normal result.
- **Alternatives considered:** A script under `evals/` (outside tsc/lint/tests); calling `runReview` in-process (would skip the CLI's argument handling and output); `tsx` to run TypeScript directly (a new dependency).

### P2-14 · What the eval counts as errored vs. scored
- **Date:** 2026-12-11
- **Task:** 2.11
- **Decision:** Scored: a clean run, or a run that ended with `AI_BAD_JSON` (one invalid response; batches before it count as valid). Errored: any other skip code (including `AI_NO_KEY`, `PR_TOO_LARGE`), a `partial` run, a non-zero CLI exit, or a report that is not JSON or fails the report schema. A run passes only with zero errored cases. Valid responses = `stats.batchesReviewed`.
- **Reason:** Bad JSON is a quality failure the target must see. Outages and crashes say nothing about review quality, and scoring a half-reviewed case would count its unreviewed batches as misses.
- **Alternatives considered:** Scoring partial runs on what was reviewed (mixes outages into quality numbers).

### P2-15 · The D4 stages run once, after all batches, in their own module
- **Date:** 2026-12-12
- **Task:** 2.8
- **Decision:** `runReview` collects line-mapped comments from every batch, then calls `refineComments` once. The critic, fix rules and safety run on inline and unplaced comments; dedupe runs on inline only; caps take both and produce `comments` and `notes`. A partial run (AI failure after some batches) is refined the same way before it is returned. The injection scan runs on the reviewable files before any AI call, so it is reported even when the AI is skipped. The verifier (2.6) is not wired; its slot is marked before caps.
- **Reason:** Dedupe and caps are about the whole PR, not one batch (a rule repeated across batches of one file, the 3-WARNING limit). Unplaced comments still reach the summary, so they get the same filtering; their lines are not trustworthy, so they are not deduped by line. D8 wants the injection warning independent of the model.
- **Alternatives considered:** Running the stages per batch (caps would allow 3 WARNINGs per batch); a separate `summaryNotes` field next to `notes` (two lists with overlapping meaning).

### P2-16 · Eval waits on rate limits: optional delay, one retry after a minute
- **Date:** 2026-12-12
- **Task:** 2.12 (eval support)
- **Decision:** `npm run eval -- --delay <s>` waits between cases (0 to 600, default 0). A case that ends with `AI_RATE_LIMITED` is run once more after 60 s; its result records `attempts: 2`, and the run prints whether the retries recovered. Other errors are not retried.
- **Reason:** The baseline run hit 429s after ~20 requests, and it was not clear whether the limit was per minute or per day. The CLI's own retries (2 s, 4 s, R4) are too short to ride out a per-minute window. A one-minute retry fixes a per-minute limit and, when it fails, shows that the limit is daily, at the cost of one extra call. Default delay 0 keeps quick `--case` checks fast.
- **Alternatives considered:** Always waiting 60 s between cases (adds ~25 minutes to every run, even when not needed); longer CLI retries (R4 is a product rule for real PRs, not an eval setting).

### P2-17 · Strict tsconfig in every eval case; drop implicit-any compiler errors
- **Date:** 2026-12-13
- **Task:** 2.12
- **Decision:** Every eval case's `base/` has a strict `tsconfig.json` (`strict`, `jsx: react-native`, `moduleResolution: bundler`), enforced by the guard test. TS7006 and TS7031 join `MISSING_DEPENDENCY_CODES`, so they are never sent to the model. Approved by Harsh.
- **Reason:** Without a tsconfig, Sameeksha falls back to `strict: false`, so the baseline's `bug-null-access` got no "possibly undefined" hint, unlike a real React Native repo. With strict on and no installed packages (S2), every callback passed to a library component (`keyExtractor={(item) => …}`) loses its type and raises 7006/7031: 13 errors in 7 cases, including a clean PR. Production reviews of strict repos had the same noise. A real implicit any in the repo's own code is still caught by the repo's own tsc.
- **Alternatives considered:** Keeping 7006/7031 and relying on the prompt's "ignore errors from missing packages" line (puts false leads in front of the model, risks wrong comments on clean PRs); dropping them only inside JSX attributes (needs AST work for little gain).

### P2-18 · A BLOCKER with no rule is never dropped as off-topic
- **Date:** 2026-12-14
- **Task:** 2.12
- **Decision:** The critic's off-topic drop now needs all three: layer not detected, no rule, and not a BLOCKER. `docs/DECISIONS.md` D4 updated to match, approved by Harsh.
- **Reason:** Round 1 missed only `gap-secret-in-log`: the model found the leaked `paymentKey` as a SECURITY BLOCKER, but layer detection is keyword-based and found no SECURITY trigger, so the critic dropped it. Layer detection decides what context and rules to send; it is too coarse to veto a crash or a leak. The opinion drop already exempts BLOCKERs, so this makes the two consistent.
- **Alternatives considered:** Adding trigger words for secrets (an endless list; the next leak uses another name); prompt changes (not approved; the model already found it). Risk: more no-rule BLOCKERs reach the PR; the verifier (2.6) is the planned check for exactly these.

### P2-19 · Eval runs can span sessions: save per case, `--resume` on the same commit
- **Date:** 2026-12-14
- **Task:** 2.12 (eval support)
- **Decision:** The results file (now `schemaVersion: 2`) is written after every case and records the commit, a dirty flag (uncommitted changes in `src/`, `evals/cases/`, `package*.json`), the planned case IDs, `fullSet`, `complete` and one entry per session. `npm run eval -- --resume <file>` re-runs only errored and missing cases into the same file. It refuses with dirty code (now or when the run started), a different commit, `--case`, `--model`, a v1 file, or a case that no longer exists. `pass` is true only when the run is complete. "Two consecutive runs" = two complete, full-set, passing files on the same commit.
- **Reason:** The key allows ~20 to 25 requests a day, fewer than one full run (25 cases, more with retries), and round 1's run stopped at 23. Splitting a run over two days is only fair if both halves measure the same code and model, hence the commit and model checks. Saving per case also means a stopped run keeps its data.
- **Alternatives considered:** Merging two `--case` runs by hand (error-prone, no guarantee of the same code); a smaller eval set (below D9's 20 to 30 cases); a paid key (Harsh's call, not needed for correctness).
