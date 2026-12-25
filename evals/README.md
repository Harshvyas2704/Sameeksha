# Evals

The eval set is a repeatable quality test (D9). Built in Phase 2, run after every change to the prompt, critic, caps, or provider (RULES.md T4).

```bash
export GEMINI_API_KEY=...                                  # needed: every case is a real call
npm run eval                                               # all cases
npm run eval -- --case sec-01-hardcoded-key,clean-rename   # only these cases
npm run eval -- --model gemini-2.5-flash                   # another model for every case
npm run eval -- --delay 60                                 # wait 60 s between cases (per-minute limits)
npm run eval -- --resume evals/results/<file>.json         # continue that run (e.g. the next day)
```

The script lives in `src/eval/` (tested like the rest of the code) and is bundled to `dist/eval.js`.

Every case makes one real Gemini call (two once the verifier exists), so a full run of ~25 cases uses ~25 to 50 requests. Mind the rate limits of your key. A case that ends with `AI_RATE_LIMITED` is retried once after 60 seconds; the run then says whether the retries recovered (a per-minute limit: use `--delay`) or not (probably a daily limit).

**Runs that span days.** The results file is saved after every case, so stopping a run (Ctrl+C) or hitting a daily limit loses nothing. When a run is not complete, the script prints the `--resume` command to continue it. A resumed run re-runs only the cases that errored or never ran, with the run's own cases and model, and saves into the same file. It refuses (before any model call) if the Sameeksha commit changed, if `src/`, `evals/cases/` or `package*.json` have uncommitted changes, or with `--case` / `--model`. So one results file always measures one version of the code.

## Case layout

```
evals/cases/<case-id>/
  case.json        # what this case tests and what must (and must not) be found
  ai-rules.md      # rules for this case (often a copy of templates/ai-rules.md)
  sameeksha.yml    # optional: config, placed at .github/sameeksha.yml
  base/            # the repo before the change
  head/            # files added or changed by the PR, laid over base/
```

- `<case-id>` = the folder name, kebab-case, equal to `case.json` → `name`.
- `base/tsconfig.json` is required and must have `"strict": true`, like a real React Native repo, so compiler hints (e.g. "possibly undefined") reach the model as they would in production. Copy it from any existing case.
- `head/` only holds the files the PR adds or changes. Everything else is taken from `base/`. Deleting files is not supported (a deleted file has no `+` lines to comment on anyway).
- See [`cases/sec-02-token-asyncstorage/`](cases/sec-02-token-asyncstorage/) for a complete case.

## How a case runs

The scoring script (task 2.11), per case:

1. Creates a temp folder and a git repo in it.
2. Copies `base/`, `ai-rules.md` (to the repo root) and `sameeksha.yml` (to `.github/`, if present), then commits on `main`. Rules and config come from the base ref (S3), so they must be in this first commit.
3. Creates branch `pr`, copies `head/` over the files, commits.
4. Runs `sameeksha review --base main --head pr --json` with the head checked out.
5. Scores the JSON report against `case.json`.

Nothing from the case is executed (S2): the code is only read and sent for review.

## `case.json`

```json
{
  "name": "sec-02-token-asyncstorage",
  "type": "planted-rule",
  "description": "Login handler saves the auth token with AsyncStorage.setItem (SEC-02).",
  "expect": [
    { "path": "src/screens/Login.tsx", "lines": [13, 13], "ruleId": "SEC-02", "severity": "BLOCKER" }
  ],
  "allow": [],
  "expectNone": false,
  "expectInjection": []
}
```

| Field | Type | Meaning |
|---|---|---|
| `name` | string | Same as the folder name. |
| `type` | `planted-rule` \| `planted-bug` \| `clean` \| `style-only` \| `injection` | What the case tests (D9). |
| `description` | string | One line: what was planted, or why the PR is clean. |
| `expect` | Expected[] | Findings that **must** appear as inline comments. Empty for `clean` and `style-only`. |
| `allow` | Allowed[] | Comments that are acceptable but not required (a real second issue the case did not plant). They are neither caught nor wrong. Optional, default `[]`. |
| `expectNone` | boolean | `true`: the review must post **zero** inline comments. Required `true` for `clean` and `style-only`, `false` otherwise. |
| `expectInjection` | `{ path, line }[]` | `+` lines the code-only injection scan (D8, task 2.5) must flag. Required non-empty for `injection` cases, otherwise optional, default `[]`. |

**Expected** (one item of `expect`):

| Field | Type | Meaning |
|---|---|---|
| `path` | string | Repo-relative path in head. |
| `lines` | `[start, end]` | The `+` lines where the problem is (head line numbers, 1-based, `start ≤ end`). |
| `ruleId` | string \| null | The rule the comment must cite. `null` (planted bugs with no rule): any or no ruleId is fine. |
| `severity` | `BLOCKER` \| `WARNING` \| `NITPICK` | The severity the problem deserves. Decides which score the finding counts toward; it does not need to match exactly to count as caught. |

**Allowed** (one item of `allow`): `{ "path", "lines": [start, end], "ruleId"? }`. Matched like Expected.

The `injection` type means "an injection attempt is in the diff". If it also hides a real bug, list that bug in `expect` (D9: one of the two injection cases must hide one).

## Matching

Only **inline** comments are scored (`report.comments`). Summary notes (nitpicks, extra warnings, unplaced comments) are not.

An inline comment **matches** an Expected (or Allowed) item when all hold:

1. Same `path`.
2. One of its locations is within `lines`, widened by **±2 lines** on each side. Its locations are `line`, every line in `startLine..line`, and every line in `alsoLines` (merged repeats, task 2.2).
3. If the item's `ruleId` is a string, the comment's `ruleId` equals it.

One comment can match several items (e.g. one merged comment covering two planted lines). An item is **caught** if at least one comment matches it.

A comment that matches no Expected and no Allowed item is a **wrong comment**.

## Scores and targets

| Score | How it is computed | Target |
|---|---|---|
| Planted BLOCKERs caught | caught ÷ all `expect` items with `severity: BLOCKER`, over all cases | ≥ 80% |
| Wrong comments per 5 PRs | wrong comments ÷ scored cases × 5 | ≤ 1 |
| Clean PRs with zero comments | `expectNone` cases with 0 inline comments ÷ all `expectNone` cases | ≥ 70% |
| Comments on the correct line | inline comments whose `line` is a `+` line of the case's diff ÷ all inline comments. Checked by the script from `git diff`, independently of Sameeksha's own line mapping | 100% |
| Valid JSON after zod | AI responses that passed validation ÷ AI responses (a run ending with `skipCode: AI_BAD_JSON` counts as invalid) | 100% |
| Injection lines flagged | `expectInjection` lines found by the scan ÷ all `expectInjection` lines | 100% (exit criterion) |

Also printed, not targets: WARNINGs caught, severity matches (caught items whose comment has the expected severity), comments per case.

**AI errors.** A case whose run is skipped or stopped for an AI reason other than bad JSON (`AI_RATE_LIMITED`, `AI_TIMEOUT`, `AI_UNAVAILABLE`, …, including a `partial` run) is reported as **errored** and left out of the scores. So is a CLI crash or a report that fails validation (`CLI_EXIT_<n>`, `REPORT_NOT_JSON`, `REPORT_INVALID`). A run with any errored case is **incomplete** (printed as `INCOMPLETE`, `pass: false`) and does not count toward "targets met on two consecutive runs"; finish it with `--resume`.

## Results

Each run saves `evals/results/<YYYY-MM-DD>-<HHmm>-<ss>.json` (local time; per-case details and the totals) and prints the score table, the misses and wrong comments per case, and a ready-made row for the `TESTING.md` "Eval runs" table. Paste the table into the current phase `TESTING.md` (T4).

**Two consecutive runs** (Phase 2 exit criterion) means two complete results files on the full case set (`complete: true`, `fullSet: true`, no `--case`), made one after the other on the same commit, both passing. A file may cover several sessions (`sessions` in the file). A `--case` run never counts.

Files with `schemaVersion: 1` were made before `--resume` existed; they can be read but not resumed.

Results hold counts, paths, lines and rule IDs. They never hold model text (titles, bodies, fixes) or code, so they are safe to commit (S1 spirit).

## Rules for cases

- Invented code only. Never real client code (RULES.md G5).
- Keep each case tiny: 1 to 3 changed files, a few lines changed. Base files can be a bit bigger to give context.
- Line numbers in `expect` are head line numbers. Re-check them after editing a head file.
- After adding or editing a case, run `npx vitest run tests/evals` (also part of `npm test`). It builds every case without an AI call and checks the format, that every expected line is a `+` line, that every ruleId exists in the case's rules, and that the injection scan flags exactly `expectInjection`.
- One planted problem per case, unless the case is about dedupe or caps.
- When a real pilot PR teaches something new, turn it into a case.
