# Phase 4: Testing

## Strategy

- Unit tests for fingerprinting, markers, quote-presence checks, ignore parsing.
- Mocked Octokit/GraphQL for loading state and resolving threads.
- The 7-step manual scenario from the README on a real PR.

## Test plan

| Area | Cases |
|---|---|
| Fingerprint (4.1) | Same code moved 2 lines → same fp; whitespace change → same fp; different rule → different fp |
| Markers (4.2) | Round-trip; unknown keys kept; body edited around marker still parses |
| State (4.3) | Only bot comments read; dismissed fps collected |
| Incremental (4.4) | last_sha ancestor → incremental; not ancestor → full + flag |
| Skip (4.5) | Known fp not posted; dismissed fp not posted |
| Resolve (4.6) | Quote gone → fixed; quote moved → open; equals fixCode → outcome=suggestion |
| Summary (4.7) | Edited, not duplicated; force-push line |
| `/ai-ignore` (4.8) | Member → dismissed; outsider → polite reply, ignored; reason optional |
| In-code ignore (4.9) | `//` and `#` styles; wrong rule id doesn't suppress; only next line |
| Rules safety (4.10, 4.11) | PR deletes rule → still enforced; warning shown; rule PR exempt |

## Manual scenario

| Step | Expected | Actual | Pass? |
|---|---|---|---|
| 1 Open PR | Review + summary | | |
| 2 Unrelated push | No duplicates | | |
| 3 Manual fix | Fixed, resolved, outcome=manual | | |
| 4 Commit suggestion | Fixed, outcome=suggestion | | |
| 5 `/ai-ignore` | Not re-posted, in summary | | |
| 6 Force-push | Full review, no duplicates, note | | |
| 7 Edit rules in PR | Still enforced, warning | | |

## Results

| Date | Task | Tests added | Result | Notes |
|---|---|---|---|---|
| | | | | |
