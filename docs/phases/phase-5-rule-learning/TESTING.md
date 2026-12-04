# Phase 5: Testing

## Strategy

- Unit tests for parsing, ID assignment, and the validator on generated files.
- Fake provider for drafting and duplicate checks.
- Mocked Octokit for branch/commit/PR creation.
- Manual checks on a real repo with a collaborator account (a friend).

## Test plan

| Area | Cases |
|---|---|
| Trigger (5.1) | Non-`/rule` comment ignored; comment on an issue (not PR) ignored |
| Permission (5.2) | OWNER/MEMBER/COLLABORATOR allowed; CONTRIBUTOR/NONE rejected with reply |
| Parse (5.3) | Text extracted; hunk captured for line comments |
| Duplicate (5.4) | Covered → reply, no PR; not covered → continue |
| Draft (5.5) | Invalid draft dropped; severity defaults to WARNING |
| ID (5.6) | SEC-01..03 active + SEC-04 retired → SEC-05 |
| Validate (5.7) | Broken draft → error reply, no PR |
| Publish (5.8) | Branch name, PR title/body, reply with link |

## Manual checks

| Step | Expected | Actual | Pass? |
|---|---|---|---|
| 1 Collaborator `/rule` | Rule PR, examples from code, next ID | | |
| 2 Duplicate | "Already covered" | | |
| 3 Outsider | Polite reply only | | |
| 4 Three `/rule` | Three PRs | | |
| 5 CODEOWNERS | Non-owner can't merge | | |
| 6 Retired ID | Not reused | | |

## Results

| Date | Task | Tests added | Result | Notes |
|---|---|---|---|---|
| | | | | |
