# Phase 4: Re-reviews and dismissals

## Goal

Make repeated pushes clean: no duplicate comments, fixed issues close themselves, developers can dismiss comments, and rule changes inside PRs are caught.

## Scope

**In:** fingerprints, markers, incremental review, force-push fallback, auto-resolve with outcome, summary edit-in-place, `/ai-ignore`, in-code `sameeksha-ignore`, `ai-rules.md` change warning.

## Related decisions

D5 (all of it), D7 (rules read from base, change warning), D9 (outcome markers).

## Tasks

### Identity of comments
- [ ] **4.1 Fingerprint** (`src/github/fingerprint.ts`). `hash(path + ruleId + normalized quote)`; normalization trims and collapses whitespace. Pure, tested for stability when lines move.
- [ ] **4.2 Marker read/write.** Parse and write `<!-- sameeksha ... -->` on comments and summary. Unknown keys preserved. Tolerant of edited comment bodies.

### Incremental review
- [ ] **4.3 Load previous state.** Read the bot's own review comments and summary on the PR (filter by bot login + marker). Collect fingerprints, `last_sha`, dismissed fingerprints.
- [ ] **4.4 Incremental diff.** If `last_sha` is in the branch history (`git merge-base --is-ancestor`), diff `last_sha...head`; otherwise full `base...head` (force-push fallback). Context still comes from the full files at head.
- [ ] **4.5 Skip known fingerprints.** New comments whose fingerprint exists (posted or dismissed) are not posted.

### Resolving and summary
- [ ] **4.6 Auto-resolve.** For each open bot comment: if its quote no longer exists in the file at head → reply "✅ Fixed in <sha>" with `outcome=suggestion` (new code equals `fixCode`) or `outcome=manual`, then resolve the thread (GraphQL `resolveReviewThread`). Quote moved to another line = still open.
- [ ] **4.7 Summary edit-in-place.** Update counts, notes, dismissed list, marker (`last_sha`, tokens, ms, reviews_today). Add a line when a force-push fallback happened.

### Dismissals
- [ ] **4.8 `/ai-ignore` replies.** On each run, read replies to bot comments; `/ai-ignore [reason]` from OWNER/MEMBER/COLLABORATOR (S8) marks that fingerprint dismissed for this PR. List in summary: `Dismissed: <rule> (<severity>) by @user, reason: <reason | none given>`.
- [ ] **4.9 In-code ignore.** `// sameeksha-ignore <ruleId>: <reason>` (also `#` comment style) on the line above suppresses that rule for the next line. Applied after the model, before posting.

### Rules safety
- [ ] **4.10 Rules from base, verified.** Confirm (test) that rules and config always come from the base ref, even when the PR edits them (S3).
- [ ] **4.11 `ai-rules.md` change warning.** If the PR diff touches the rules file and the PR is not a Sameeksha rule PR, add the summary warning from D7.

## Exit criteria

- [ ] All tasks ticked, tests pass.
- [ ] Manual scenario on a real PR (recorded in `TESTING.md`):
  1. Open PR → review posted.
  2. Push an unrelated commit → no duplicate comments.
  3. Fix one issue manually → "✅ Fixed", thread resolved, `outcome=manual`.
  4. Commit a suggestion → "✅ Fixed", `outcome=suggestion`.
  5. `/ai-ignore` a warning → not re-posted, listed in summary.
  6. Force-push → full re-review, still no duplicates, force-push line in summary.
  7. Edit `ai-rules.md` in the PR to delete a rule → rule still enforced, warning shown.
- [ ] Test for S8 exists.
- [ ] Harsh confirmed.
