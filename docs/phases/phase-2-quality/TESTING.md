# Phase 2: Testing

## Strategy

- Unit tests for each filter stage with hand-written comment arrays (no model calls).
- The eval set is the main quality test for this phase. Real model calls, run with `npm run eval`.

## Test plan

| Area | Cases |
|---|---|
| Critic (2.1) | Style comment dropped; opinion dropped; BLOCKER with no rule kept; off-topic dropped; fake ruleId → null; severity lowered to rule default |
| Dedupe (2.2) | Two comments same line → one; 6 inline-style hits in one file → one comment listing lines |
| Fix rules (2.3) | Bad range → GUIDE; needs import → GUIDE; SECURITY BLOCKER → GUIDE |
| Safety (2.4) | URL added → GUIDE; fetch added → GUIDE; eval → GUIDE; import → GUIDE; 12-line fix → GUIDE; typo fix stays COMMIT |
| Injection (2.5) | Each phrase detected; normal code not flagged; detection works even if provider returns nothing |
| Verifier (2.6) | "no" drops; "yes" keeps; verifier error keeps comment; only BLOCKER / null-rule comments sent |
| Caps (2.7) | 12 BLOCKERs → 10 inline + 2 in notes; 7 WARNINGs → 3 inline by ranking; nitpicks always in notes |

## Eval runs

Paste the scoring script's table for every run (T4).

| Date | Change made | BLOCKERs caught | Wrong per 5 PRs | Clean = 0 | Line acc. | Valid JSON | Pass? |
|---|---|---|---|---|---|---|---|
| | baseline | | | | | | |

## Results

| Date | Task | Tests added | Result | Notes |
|---|---|---|---|---|
| | | | | |
