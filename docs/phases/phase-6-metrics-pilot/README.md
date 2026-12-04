# Phase 6: Metrics and pilot

## Goal

Measure whether Sameeksha helps, run a real pilot with collaborators, and prepare the material to pitch it to the company.

## Scope

**In:** marker completeness, weekly report workflow, GraphQL collection, metrics and per-rule health, report issue, live pilot with friends, pitch document.

**Out:** company-wide report across repos (v2).

## Related decisions

D9 (metrics, thresholds, collection), D5 (outcome markers), prerequisite (PR workflow).

## Tasks

### Data
- [ ] **6.1 Marker audit.** Confirm every comment, fix reply, and summary carries the fields the report needs (fp, rule, sev, fix, layer, outcome, last_sha, tokens, ms). Add tests.
- [ ] **6.2 Report workflow template** (`templates/workflows/sameeksha-report.yml`). `schedule` weekly + `workflow_dispatch`. Permissions: `contents: read`, `pull-requests: read`, `issues: write`.
- [ ] **6.3 Collector** (`src/report/collect.ts`). GraphQL: PRs updated in the period, bot comments, replies, reactions, thread resolution, merge state. Paginate; stay within rate limits.
- [ ] **6.4 Metrics** (`src/report/metrics.ts`). Fix rate, suggestion acceptance, dismiss rate, silently ignored (merged with open, undismissed bot threads), reactions, quiet PRs, tokens/run time/failures. Per-rule table. Threshold flags from D9. Pure function, tested with fixture data.
- [ ] **6.5 Report issue.** Create "Sameeksha Report: Week N, YYYY" with the metrics, per-rule table, and flagged rules. Counts and rule IDs only, never code.

### Pilot
- [ ] **6.6 Sample repo.** A small realistic app (RN or web) with seed `ai-rules.md`, Sameeksha workflows, CODEOWNERS. Friends added as **collaborators** (not forks).
- [ ] **6.7 Pilot guide** for friends: how to branch, open PRs, use `/ai-ignore` and `/rule`, react 👍/👎 on every bot comment.
- [ ] **6.8 Run the pilot** for 2+ weeks. Collect at least 2 weekly reports. Turn good real PRs into new eval cases.
- [ ] **6.9 Pitch document.** Problem, how it works, privacy and cost (honest numbers), prerequisites (PR workflow, paid plan for CODEOWNERS on private repos, paid Gemini key for client repos), eval scores, pilot metrics, rollout plan.

## Exit criteria

- [ ] All tasks ticked, tests pass.
- [ ] Two weekly report issues generated from real pilot data.
- [ ] Pilot metrics recorded in `TESTING.md` with a short interpretation.
- [ ] Pitch document reviewed by Harsh.
