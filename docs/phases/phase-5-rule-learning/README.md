# Phase 5: Rule learning loop

## Goal

A senior comments `/rule <plain text>` on any PR, and Sameeksha immediately opens a small PR that adds a properly formatted rule to `ai-rules.md`. Only the tech lead (code owner) can merge it.

## Scope

**In:** commands workflow, permission checks, `/rule` parsing, AI drafting, ID assignment, retired handling, validation, duplicate check, branch + commit + PR creation, CODEOWNERS setup docs.

## Related decisions

D6 (rules format, IDs, retired), D7 (all of it), D8 (author_association, separate job, contents: write).

## Tasks

### Workflow
- [ ] **5.1 Commands workflow template** (`templates/workflows/sameeksha-commands.yml`). Triggers: `issue_comment` (on PRs only) and `pull_request_review_comment`. Runs only if the body starts with `/rule`. Permissions: `contents: write`, `pull-requests: write`. Never checks out or runs PR code (S2).
- [ ] **5.2 Permission check.** `author_association` must be OWNER, MEMBER, or COLLABORATOR (S8). Otherwise polite reply, stop.

### Drafting
- [ ] **5.3 Parse command.** `/rule <text>`; collect the commented code (line comment: the diff hunk; PR comment: none) for examples.
- [ ] **5.4 Duplicate check.** Send the text + existing active rules to the model; if covered, reply "Already covered by <ID> (<title>). No PR opened." and stop.
- [ ] **5.5 Draft rule.** Model returns layer, title, body, detect keywords, bad/good examples (zod-validated). Severity forced to WARNING unless the model suggests otherwise for SECURITY, and even then default WARNING (tech lead raises it).
- [ ] **5.6 Assign ID.** Code computes the next number for the layer prefix across active **and retired** rules. Never reuses.
- [ ] **5.7 Validate.** Run the Phase 1 rules validator on the full new file. Invalid → reply with the error, no PR.

### Publishing
- [ ] **5.8 Create rule PR.** Branch `sameeksha/rule-<id>` from base, commit the updated `ai-rules.md`, open PR titled "Rule proposal: <ID> <title>" with body: proposer, link to source comment, original text. Reply on the source comment with the PR link.
- [ ] **5.9 Mark rule PRs.** Add a marker/label so Phase 4's "rules changed" warning skips them.
- [ ] **5.10 CODEOWNERS docs + template** (`templates/CODEOWNERS`). Explain branch protection "Require review from Code Owners" and the paid-plan note for private repos.

## Exit criteria

- [ ] All tasks ticked, tests pass.
- [ ] Manual checks (recorded in `TESTING.md`):
  1. Collaborator `/rule` on a line → rule PR with real code examples, correct next ID.
  2. Duplicate `/rule` → "Already covered", no PR.
  3. Outsider `/rule` (public repo) → polite reply, nothing else.
  4. Three `/rule` comments → three separate PRs.
  5. With CODEOWNERS + protection: non-owner cannot merge the rule PR.
  6. Retired rule ID is not reused.
- [ ] Harsh confirmed.
