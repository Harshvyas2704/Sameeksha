# Phase 3: Testing

## Strategy

- Unit tests for renderers (snapshots) and for event parsing (fixture event payloads).
- Octokit calls tested with a mocked client: assert the exact request shape (`event: "COMMENT"`, `side: "RIGHT"`, lines).
- Manual end-to-end runs on real repos, recorded below.

## Test plan

| Area | Cases |
|---|---|
| Entry (3.3) | Base/head SHAs from `opened` and `synchronize` payloads; key masked |
| Skips (3.5) | Draft; fork (no key); no key; limit reached; each exits 0 with the right note |
| dataPolicy (3.6) | client reminder logged; debugPrompts ignored for client |
| Renderer (3.7) | COMMIT, GUIDE, NONE snapshots; marker present and parseable; markdown escaping of code |
| Summary (3.8) | Counts; collapsed section; marker with last_sha |
| Post (3.9) | Request uses COMMENT only; multi-line uses start_line; no approve/request-changes path exists |
| Failure (3.11) | Provider throws → exit 0 + note; own bug → non-zero |

## Manual end-to-end checklist

| Date | Repo | Scenario | Expected | Actual | Pass? |
|---|---|---|---|---|---|
| | linkedin-writer | Open PR with a planted SEC issue | BLOCKER inline + summary | | |
| | linkedin-writer | Click Commit suggestion | Commit created, code correct | | |
| | linkedin-writer | Draft PR | No review | | |
| | linkedin-writer | Remove secret temporarily | Skip note, check green | | |
| | private repo | Open PR | Review posted, minutes used ~1 | | |
| | any | Read the Actions log | No code / prompt / key | | |

## Results

| Date | Task | Tests added | Result | Notes |
|---|---|---|---|---|
| | | | | |
