# Phase 3: GitHub Action

## Goal

Package the Phase 1 + 2 core as a GitHub Action that runs on real PRs and posts **one review** (inline comments) plus **one summary comment**.

## Scope

**In:** action metadata, bundling, workflow template, triggers/permissions/concurrency, skip conditions, rendering, posting, summary, failure behavior, secret handling, per-PR daily limit.

**Out:** fingerprints and re-review logic (Phase 4). In this phase, every run reviews the full PR diff and creates a new review. That is fine for testing; Phase 4 fixes duplicates.

## Related decisions

D1 (keys, dataPolicy), D2 (Action, triggers, permissions, failure behavior), D4 (rendering, COMMENT only), D8 (logs, secrets, limits, forks).

## Tasks

### Packaging
- [ ] **3.1 `action.yml`.** `runs.using: node24`, `main: dist/index.js`, inputs: `api-key`, `config-path` (optional), `github-token` (default `${{ github.token }}`), `mode` (`review` | `rule` | `report`, default `review`; `rule` and `report` are implemented in Phases 5 and 6, until then they exit with "not implemented yet").
- [ ] **3.2 Bundling.** `npm run build` produces one `dist/index.js` (esbuild or ncc). `dist/` is committed on release tags only. Document the release steps.
- [ ] **3.3 Action entry** (`src/action`). Read inputs, call `core.setSecret` on the key (S6), detect base/head SHAs from the event, run the core pipeline.
- [ ] **3.4 Workflow template** (`templates/workflows/sameeksha.yml`). Triggers, permissions, concurrency, checkout with enough history (`fetch-depth: 0`).

### Run conditions
- [ ] **3.5 Skip conditions.** Draft PR → skip. Fork PR (no secret) → skip. No key → skip with note. Daily limit reached (count from summary markers) → skip with note. All exit 0.
- [ ] **3.6 dataPolicy handling.** `client` → log reminder that a paid key is required. `debugPrompts` ignored unless `internal` (S9).

### Posting
- [ ] **3.7 Comment renderer** (`src/github/render.ts`). Severity icon + title, body, `suggestion` block for COMMIT, numbered steps + example for GUIDE, rule footer, hidden marker (`<!-- sameeksha ... -->`). Pure function, snapshot-tested.
- [ ] **3.8 Summary renderer.** PR summary, layers touched, counts, collapsed notes (nitpicks, extra warnings, unmapped comments, injection warnings, `.env` findings), dismissed list placeholder, hidden marker with `last_sha`, tokens, ms, reviews_today.
- [ ] **3.9 Post review** (`src/github/post.ts`). `pulls.createReview` with `event: "COMMENT"`, `comments[]` using `line`/`start_line`/`side: "RIGHT"`. Never any other event (S7).
- [ ] **3.10 Summary comment.** Create on first run; find and edit by marker on later runs (edit-in-place logic itself is completed in Phase 4).
- [ ] **3.11 Failure behavior.** Wrap the whole run: AI/network errors → short note + exit 0 (R1). Own bugs → exit non-zero with a safe error code.

### Real-world checks
- [ ] **3.12 Dogfood on linkedin-writer** (public) with a free-tier key and `dataPolicy: internal`.
- [ ] **3.13 Test on a private repo** to confirm permissions and minutes usage.
- [ ] **3.14 README for users.** Install steps: add secret, copy workflow, add `ai-rules.md`, optional config.

## Exit criteria

- [ ] All tasks ticked, tests pass, `dist/` builds.
- [ ] On a real PR: one review with inline comments on correct lines, working "Commit suggestion" buttons, one summary comment.
- [ ] Draft, fork, missing key, and AI failure all behave as specified (manually verified, recorded in `TESTING.md`).
- [ ] Logs of a real run contain no code, prompts, or key (checked by reading the run log).
- [ ] Tests exist for S6, S7.
- [ ] Harsh has seen it work on his own PR and confirmed.
