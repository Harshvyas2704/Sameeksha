# Phase 6: Testing

## Strategy

- Metrics are pure functions tested with fixture PR data (no API).
- Collector tested against recorded GraphQL responses.
- The pilot itself is the real-world test.

## Test plan

| Area | Cases |
|---|---|
| Markers (6.1) | Every rendered artifact has required fields |
| Collector (6.3) | Pagination; bot comments filtered by login + marker; reactions counted |
| Metrics (6.4) | Fix rate; acceptance from outcome=suggestion; silently ignored only for merged PRs; per-rule table; threshold flags |
| Report (6.5) | Issue body has no code; title format |

## Pilot metrics

| Week | PRs | Comments | Fix rate | Acceptance | Dismiss | Silently ignored | 👍/👎 | Notes |
|---|---|---|---|---|---|---|---|---|
| | | | | | | | | |

## Interpretation

(What worked, what was noisy, which rules to change.)

## Results

| Date | Task | Tests added | Result | Notes |
|---|---|---|---|---|
| | | | | |
