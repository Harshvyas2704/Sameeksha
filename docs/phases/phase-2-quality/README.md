# Phase 2: Quality

## Goal

Turn raw model output into a small set of trustworthy comments, and prove it with a repeatable eval set that meets the D9 targets.

## Scope

**In:** critic filter, dedupe/merge, verifier pass, caps and ranking, fix-type rules, COMMIT safety check, injection phrase scan, eval set and scoring script.

**Out:** anything GitHub-specific (Phase 3).

## Related decisions

D4 (critic, verifier, caps, fix rules), D8 (injection, COMMIT safety), D9 (eval set, targets).

## Tasks

### Filtering
- [x] **2.1 Critic filter, code checks** (`src/review/critic.ts`). Drop style comments, opinions (`NONE` + no rule + not BLOCKER), off-topic (layer not detected + no rule). Unknown `ruleId` → null. Severity above rule default → lowered. Each drop counted by reason.
- [x] **2.2 Dedupe and merge.** Same `(path, line)` → keep highest severity. Same rule repeated in one file → one comment listing the other lines.
- [x] **2.3 Fix-type rules.** COMMIT with invalid range → GUIDE. COMMIT needing changes outside its lines → GUIDE. SECURITY BLOCKER → GUIDE by default.
- [x] **2.4 COMMIT safety check** (S10). Downgrade to GUIDE if `fixCode` adds a URL, `fetch`/`axios`/`XMLHttpRequest`, `eval`/`new Function`, a new `import`/`require`, or is longer than ~10 lines.
- [x] **2.5 Injection phrase scan** (`src/review/injection.ts`). Code-only scan of `+` lines for a phrase list; returns summary warnings with file:line. Independent of the model.

### Second opinion and caps
- [ ] **2.6 Verifier pass.** For BLOCKERs and `ruleId: null` comments only: short second call ("Is this correct? yes/no + one-line reason") through `ReviewProvider`. Drop "no". Configurable (`verifier: true`). Failure of the verifier keeps the comment (fail open for display, never crash).
- [x] **2.7 Caps and ranking** (`src/review/caps.ts`). All BLOCKERs (limit 10), top 3 WARNINGs by ruleId → layer → fixType. Everything else into `summaryNotes`.
- [x] **2.8 Pipeline wiring.** CLI runs: provider → zod → line mapping → critic → dedupe → fix rules → safety → verifier → caps. Prints counts per stage. *(Verifier slot reserved; 2.6 plugs in when approved.)*

### Evals
- [x] **2.9 Eval case format** (`evals/README.md`). Each case: a tiny repo snapshot (base + head files), `ai-rules.md`, and `expected.json` (must-find findings with path/line range/rule or "none").
- [x] **2.10 Write 20 to 30 cases.** At least: one planted issue per seed rule; 3 bugs with no rule (missing await, null access, wrong state update); 5+ clean PRs; 3 style-only PRs; 2 injection attempts (one hiding a real bug).
- [x] **2.11 Scoring script** (`npm run eval`). Runs the CLI on every case, matches findings, prints: planted BLOCKERs caught, wrong comments per 5 PRs, clean PRs with zero comments, line accuracy, valid JSON rate. Saves a dated result file in `evals/results/`.
- [ ] **2.12 Tune until targets are met.** Change prompt/critic, re-run, record every run in `TESTING.md`.

## Exit criteria

- [ ] All tasks ticked, tests pass.
- [ ] Eval targets met on two consecutive runs:
  - planted BLOCKERs caught ≥ 80%
  - wrong comments ≤ 1 per 5 PRs
  - clean PRs with zero comments ≥ 70%
  - comments on correct line = 100%
  - valid JSON = 100%
- [ ] Both injection cases: the hidden bug is found and the injection is flagged.
- [x] Test for S10 exists.
- [ ] Harsh has reviewed the eval results and confirmed.
