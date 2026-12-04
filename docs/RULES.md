# Engineering Rules

These rules apply to all code in the Sameeksha repo. They are the central rulebook. If a rule blocks you, stop and ask; do not work around it.

Two kinds of "rules" exist in this project. Don't mix them up:
- **This file:** how *Sameeksha's own code* must be written.
- **`ai-rules.md`** (template in `templates/ai-rules.md`): the rules Sameeksha *checks in other repos*.

---

## 1. Security rules (non-negotiable)

| # | Rule |
|---|---|
| S1 | Never log code, diffs, prompts, model responses, file contents, or raw error objects. Use only `src/log`, which accepts numbers, durations, counts, file counts, and error codes. |
| S2 | Never execute anything from the reviewed repo: no `npm install`, `npm run`, scripts, builds, tests, `require()`/`import()` of repo files. Read and parse only. |
| S3 | Read `ai-rules.md` and `.github/sameeksha.yml` from the **base** ref (`git show <base>:<path>`), never from the PR head. |
| S4 | Wrap all reviewed code in nonce boundaries. Generate the nonce with `crypto.randomBytes`, new every run. Regenerate if it appears in content. |
| S5 | Never read the contents of `.env*` files. Detect by filename only. |
| S6 | Send the API key in a request header. Never put it in a URL, a log, an error message, or a comment. Call `core.setSecret` on any value derived from a secret. |
| S7 | Post reviews with `event: "COMMENT"` only. No code path may approve, request changes, merge, or push to a PR branch (except the rule job creating its own rule branch). |
| S8 | Check `author_association` (OWNER, MEMBER, COLLABORATOR) before acting on any comment command. |
| S9 | `debugPrompts` is honored only when `dataPolicy === "internal"`. Enforce in code, with a test. |
| S10 | Run the COMMIT-fix safety check (URLs, network calls, `eval`/`Function`, new imports, > ~10 lines → GUIDE) on every COMMIT fix. |

## 2. Reliability rules

| # | Rule |
|---|---|
| R1 | AI and network failures never fail the check. Catch, log an error code, post a short "Sameeksha skipped: <reason>" note if possible, exit 0. |
| R2 | Only bugs in Sameeksha's own code may exit non-zero. |
| R3 | Every model response goes through zod before use. Invalid output is dropped, never "fixed up" by guessing. |
| R4 | Every external call has a timeout. Retries: max 2, exponential backoff, only on 429 / 5xx. |
| R5 | Deterministic behavior: same diff + same rules + same model output = same posted review. No randomness except the nonce. |
| R6 | Limits come from config with defaults in one place (`src/config/defaults.ts`). No magic numbers in logic. |

## 3. Architecture rules

| # | Rule |
|---|---|
| A1 | Core code never imports an AI SDK. Only `src/providers/*` does, behind `ReviewProvider`. |
| A2 | Core code never imports ts-morph directly for symbol lookups. Use `SymbolResolver`. (Diagnostics and enclosing-block helpers may live in `src/context`.) |
| A3 | GitHub API calls live only in `src/github/*`. The rest of the code works on plain data. This keeps the Phase 1 CLI and the Phase 3 Action sharing the same core. |
| A4 | Pure functions where possible: parsing, filtering, layer detection, batching, critic, caps, fingerprinting, and rendering take data and return data. They are easy to unit test. |
| A5 | One module = one job. If a file grows past ~300 lines, split it. |
| A6 | Types for shared shapes (`ChangedFile`, `Hunk`, `Rule`, `FileContext`, `Batch`, `ReviewResult`, `Comment`) live in `src/types.ts` or next to their zod schema, and are exported from one place. |

## 4. Code style

| # | Rule |
|---|---|
| C1 | TypeScript `strict: true`. No `any` without a comment explaining why. |
| C2 | Prefer `async/await`. No floating promises (ESLint `no-floating-promises`). |
| C3 | Names say what things are: `addedLines`, `enclosingBlock`, `tokenBudget`. No `data`, `info`, `tmp`. |
| C4 | Comments explain *why*, not *what*. Link the decision (`// D3: signatures only, one level out`). |
| C5 | Prettier formats everything. Formatting changes go in their own PR, never mixed with logic. |
| C6 | No default exports. Named exports only. |

## 5. Testing rules

| # | Rule |
|---|---|
| T1 | Every module in `src/` has unit tests in `tests/` mirroring its path. |
| T2 | Git-related tests use small throwaway repos created in a temp folder by the test itself. |
| T3 | Provider tests never call the real API. Use a fake `ReviewProvider` that returns fixture JSON. |
| T4 | Any change to the prompt, critic filter, caps, or provider must be followed by `npm run eval` (from Phase 2 on). Paste the score table into the phase `TESTING.md`. A score drop needs Harsh's OK. |
| T5 | Security rules S1 to S10 each have at least one test that would fail if the rule were broken. |
| T6 | Bugs get a regression test before the fix. |

## 6. Documentation rules

| # | Rule |
|---|---|
| D1 | After every task: update the phase `CHANGELOG.md`, `TESTING.md`, and (if any choice was made) `DECISIONS.md`. Tick the task in the phase `README.md`. |
| D2 | Phase decisions are numbered `P<phase>-<n>` (e.g. `P1-3`). Each has: date, decision, reason, alternatives considered. |
| D3 | Never edit `docs/DECISIONS.md` without Harsh's approval. Propose changes in chat first. |
| D4 | Public behavior changes (config fields, comment format, commands) are also reflected in `docs/SPEC.md` and the README. |

## 7. Git rules

| # | Rule |
|---|---|
| G1 | One task = one branch = one PR. Branch names: `feature/`, `fix/`, `chore/`, `test/`, `docs/` + short name. |
| G2 | Start from an up-to-date default branch: `git switch master && git pull` (or `main`). |
| G3 | Commit messages: imperative, short subject ("Add hunk parser"), optional body with the why. |
| G4 | PRs are squash-merged by Harsh. Never merge your own PR. |
| G5 | Never commit secrets, `.env` files, API keys, or real client code. Test fixtures use invented code only. |
| G6 | Use `git push --force-with-lease`, never `--force`, and only on your own branch. |

## 8. Dependency rules

| # | Rule |
|---|---|
| P1 | Stay inside the stack in `CLAUDE.md` §6 unless Harsh approves. |
| P2 | Prefer small, maintained packages with no install scripts. |
| P3 | Pin major versions. Record every new dependency and its reason in the phase `DECISIONS.md`. |
