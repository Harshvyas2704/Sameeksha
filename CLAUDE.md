# CLAUDE.md: Sameeksha

Read this file fully at the start of every session. It tells you what this project is, where the source of truth lives, and how to work.

---

## 1. What this project is

**Sameeksha** (समीक्षा, Sanskrit for "review") is an AI pull request reviewer that runs as a **GitHub Action**.

When a PR is opened or updated, Sameeksha reads the diff, builds focused context, checks it against the repo's own rules in `ai-rules.md`, and posts a small number of high-signal review comments. Simple fixes come as 1-click GitHub suggestions. It acts like a senior engineer's pre-review, not a noisy linter.

Core promises:

- **Few, useful comments.** All BLOCKERs, max 3 WARNINGs inline, everything else collapsed.
- **Repo-specific rules.** Each repo owns its `ai-rules.md`. Rules grow through a `/rule` loop approved by the tech lead.
- **Stateless.** No database. GitHub itself (comments, hidden markers, PR history) is the storage.
- **Bring your own key.** The tool ships with no API key. Whoever owns the code supplies it.

## 2. Who you are working with

The owner is **Harsh**, a React Native developer moving into backend engineering. When you explain something:

- Be direct and concise. Plain language, no filler.
- Prefer practical examples with working code over theory.
- Compare to JavaScript / Node.js equivalents when it helps.
- When you make a non-obvious choice, say why in 1 to 2 sentences.

## 3. Source of truth (read before coding)

| File                               | What it holds                          | Can you change it?                           |
| ---------------------------------- | -------------------------------------- | -------------------------------------------- |
| `docs/SPEC.md`                     | Full product spec and architecture     | Only with Harsh's approval                   |
| `docs/DECISIONS.md`                | Locked decisions D1 to D9              | **No.** Propose changes, never edit silently |
| `docs/RULES.md`                    | Engineering rules the code must follow | Only with Harsh's approval                   |
| `docs/ROADMAP.md`                  | Phases, status, exit criteria          | Update status only                           |
| `docs/phases/<phase>/README.md`    | Tasks for that phase                   | Tick tasks as you finish them                |
| `docs/phases/<phase>/TESTING.md`   | Test plan and results                  | Add results                                  |
| `docs/phases/<phase>/CHANGELOG.md` | What changed, per task                 | Append after every task                      |
| `docs/phases/<phase>/DECISIONS.md` | Small decisions made inside the phase  | Append new ones                              |

If code and docs disagree, the docs win. If a doc seems wrong, stop and ask.

## 4. Current phase

**Phase 1: Local CLI** (`docs/phases/phase-1-local-cli/`)

Do not start work from a later phase until the current phase's exit criteria are met and Harsh confirms.

## 5. How to work (every task)

1. Open the current phase `README.md`. Pick the **first unchecked task**.
2. Tell Harsh in one line what you are about to do.
3. Create a branch: `git switch -c <type>/<short-name>` (types: `feature/`, `fix/`, `chore/`, `test/`, `docs/`).
4. Implement it, following `docs/RULES.md`.
5. Write or update tests. Run `npm test`. All tests must pass.
6. Update the phase docs:
   - `CHANGELOG.md`: what changed, files touched.
   - `TESTING.md`: tests added and their result.
   - `DECISIONS.md`: any choice you made that the docs didn't already cover.
7. Tick the task in the phase `README.md`.
8. Commit with a clear message, push, and open a PR with `gh pr create`. Harsh reviews and merges (squash).
9. Summarize in 2 to 4 lines: what you built, how to try it, anything left open.

One task per branch and per PR. Keep PRs small.

## 6. Tech stack

| Area            | Choice                                                                                                                                                 |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Language        | TypeScript, `strict: true`                                                                                                                             |
| Runtime         | Node 24 (GitHub Actions runs JavaScript actions on Node 24)                                                                                            |
| Package manager | npm                                                                                                                                                    |
| Tests           | vitest                                                                                                                                                 |
| Validation      | zod                                                                                                                                                    |
| Code analysis   | ts-morph (wraps the TypeScript compiler)                                                                                                               |
| AI              | Google Gemini via `@google/genai`, structured JSON output. Check the current docs for the exact structured-output API, it changes between SDK versions |
| GitHub          | `@actions/core`, `@actions/github` (Octokit), GraphQL for bulk reads                                                                                   |
| Globs           | `picomatch` (or `minimatch`)                                                                                                                           |
| Bundling        | esbuild (or `@vercel/ncc`) into a single `dist/index.js`                                                                                               |
| Lint / format   | ESLint + Prettier                                                                                                                                      |

Add a new dependency only if it removes real work. Note it in the phase `DECISIONS.md`.

## 7. Target layout

```
src/
  cli/            # Phase 1: local CLI entry (sameeksha review ...)
  action/         # Phase 3: GitHub Action entry
  config/         # config loading + defaults (zod)
  git/            # git diff, hunk parsing, base/head handling
  filter/         # skip list, .env detection, linguist-generated
  rules/          # ai-rules.md parser, validator, layer detection
  context/        # ts-morph project, enclosing block, imports, signatures, diagnostics
  batch/          # token estimate, packing, splitting
  prompt/         # prompt builder, nonce boundaries
  providers/      # ReviewProvider interface + gemini.ts
  review/         # schema, validation, line mapping, critic, caps
  github/         # rendering comments, posting reviews, markers, fingerprints
  log/            # the only logging wrapper
tests/            # unit tests mirror src/
evals/            # eval cases + scoring script (Phase 2)
templates/        # files users copy into their repos
docs/
```

## 8. Commands

```bash
npm install
npm test                 # unit tests
npm run lint
npm run build            # bundle to dist/
npm run review -- --base master --head HEAD   # Phase 1 CLI on the current repo
npm run eval             # Phase 2+: run eval set and print scores
```

## 9. Hard rules (summary, full list in docs/RULES.md)

1. **Never log code, diffs, prompts, or model responses.** Only numbers and error codes, through `src/log`.
2. **Never execute code from the reviewed repo.** No `npm install`, scripts, builds, or tests on the target repo. Reading and parsing only.
3. **AI failures never fail the check.** Timeouts, 429s, bad JSON: log a warning, exit successfully.
4. **Read rules from the base branch** (`git show <base>:ai-rules.md`), never from the PR head.
5. **Wrap reviewed code in random nonce boundaries.** New nonce every run.
6. **Validate every model output with zod** before using it.
7. **Comments only on `+` lines**, verified by `quote`.
8. **Post reviews as `COMMENT` only.** Never approve, request changes, or merge.
9. **Send the API key in a header**, never in a URL. Use `core.setSecret` for anything derived from a secret.
10. **Never read `.env` file contents.** Detect them by name only.

## 10. When to stop and ask

- A task needs something that contradicts `docs/DECISIONS.md`.
- A task is unclear or bigger than one PR.
- You want to add a dependency that isn't in the stack table.
- A test can't pass without changing a locked decision.
- Anything touches secrets, permissions, or what gets sent to the AI.
