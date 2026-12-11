# Sameeksha

**Sameeksha** (समीक्षा, "review") is an AI pull request reviewer that runs as a GitHub Action. It acts like a senior engineer's pre-review: a few high-signal comments, checked against your repo's own rules, with 1-click fixes where they're safe.

> Status: in development. See [docs/ROADMAP.md](docs/ROADMAP.md).

## What it does

- Reviews every push to an open PR, only the new commits.
- Checks changes against your repo's `ai-rules.md` (Security, API, UI, Navigation layers).
- Posts all blockers and at most 3 warnings inline. Everything else is collapsed in one summary.
- Offers GitHub "Commit suggestion" fixes for simple issues, step-by-step guides for bigger ones.
- Resolves its own comments when you fix them. `/ai-ignore` dismisses one.
- Learns: comment `/rule <text>` and it opens a PR adding the rule, for the tech lead to approve.
- Stores nothing. No database. Bring your own Gemini API key.

## Docs

| Doc                                    | What                                           |
| -------------------------------------- | ---------------------------------------------- |
| [CLAUDE.md](CLAUDE.md)                 | Master prompt for AI-assisted development      |
| [docs/SPEC.md](docs/SPEC.md)           | Product spec and architecture                  |
| [docs/DECISIONS.md](docs/DECISIONS.md) | Locked design decisions D1 to D9               |
| [docs/RULES.md](docs/RULES.md)         | Engineering rules for this codebase            |
| [docs/ROADMAP.md](docs/ROADMAP.md)     | Phases and status                              |
| [docs/phases/](docs/phases/)           | Per-phase tasks, testing, changelog, decisions |
| [templates/](templates/)               | Files to copy into a repo that uses Sameeksha  |
| [evals/](evals/)                       | Quality test set                               |

## Try it locally (Phase 1)

```bash
npm install
export GEMINI_API_KEY=...        # your own key; without it the review is skipped
npm run review -- --base main --head HEAD          # pretty output
npm run review -- --base main --head HEAD --json   # full report as JSON
npm run review -- --base main --model gemini-2.5-flash   # another model for this run
npm run eval                                       # score the eval set (real model calls, see evals/README.md)
```

Check out the head branch first: context is read from the working tree. Rules and config are read from `--base`. Exit code is 0 even when the AI fails; 1 means invalid config or rules, or a bad ref.

## Using it (once released)

1. Add a `GEMINI_API_KEY` secret to the repo or org.
2. Copy `templates/workflows/sameeksha.yml` to `.github/workflows/`.
3. Copy `templates/ai-rules.md` to the repo root and edit the rules.
4. Optional: `templates/sameeksha.yml` to `.github/sameeksha.yml`.
5. Merge through pull requests. Sameeksha reviews every PR.

## License

TBD.
