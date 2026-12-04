# Roadmap

Each phase has its own folder in `docs/phases/` with four files:
- `README.md`: goal, scope, tasks (checklist), exit criteria
- `TESTING.md`: test plan and results
- `CHANGELOG.md`: what changed, per task
- `DECISIONS.md`: small decisions made during the phase

A phase is done when every exit criterion is met **and Harsh confirms**. Then update the status here and the "Current phase" line in `CLAUDE.md`.

| # | Phase | Goal | Status |
|---|---|---|---|
| 1 | [Local CLI](phases/phase-1-local-cli/README.md) | Run a full review of a local git diff from the terminal and print validated comments | 🚧 In progress |
| 2 | [Quality](phases/phase-2-quality/README.md) | Critic filter, verifier, caps, safety checks, and an eval set that meets the targets | ⏳ Not started |
| 3 | [GitHub Action](phases/phase-3-github-action/README.md) | Package as a GitHub Action that posts one review + summary on real PRs | ⏳ Not started |
| 4 | [Re-reviews](phases/phase-4-re-reviews/README.md) | Fingerprints, incremental review, auto-resolve, `/ai-ignore`, in-code ignore | ⏳ Not started |
| 5 | [Rule learning](phases/phase-5-rule-learning/README.md) | `/rule` comment → drafted rule PR, approved by code owners | ⏳ Not started |
| 6 | [Metrics and pilot](phases/phase-6-metrics-pilot/README.md) | Weekly report, live testing with collaborators, pitch material | ⏳ Not started |

Status values: ⏳ Not started · 🚧 In progress · ✅ Done

## Dependency between phases

```
Phase 1 (CLI core) ──► Phase 2 (quality + evals) ──► Phase 3 (Action) ──► Phase 4 (re-reviews)
                                                             │
                                                             ├──► Phase 5 (rule loop)
                                                             └──► Phase 6 (metrics + pilot, needs 4)
```

Phases 1 and 2 run entirely on a laptop: no GitHub Action, no PR comments. This keeps the feedback loop fast while the review quality is being built.

## v2 backlog (after the pilot)

- `SymbolResolver` for other languages: LSP (pyright, gopls, clangd...) with tree-sitter name-search fallback.
- Company-wide metrics report across repos.
- Optional GitHub App (org-wide install, custom bot identity) if adoption grows.
- Local model provider (Ollama) for repos where code must not leave the network.
- Behavior-change detection: callers of a changed function in unchanged files.
