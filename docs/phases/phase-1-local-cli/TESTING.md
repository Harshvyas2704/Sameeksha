# Phase 1: Testing

## Strategy

- **Unit tests** (vitest) for every module. Pure functions get table-driven tests.
- **Temp git repos** created inside tests for diff parsing and base-ref reads (T2).
- **Fake provider** returning fixture JSON for everything after the model call (T3). The real Gemini API is only used in manual runs.
- **Manual runs** of the CLI on real diffs at the end of the phase.

## Test plan

| Area | Cases |
|---|---|
| Logging (1.2) | Allowed fields log; a code string is rejected; error objects are reduced to code/status |
| Config (1.3) | No file = defaults; partial file merges; bad type = clear error; read from base ref, not head |
| Hunk parser (1.4) | Single hunk; multiple hunks; added file; deleted file (no `+` lines); rename; binary skipped; `-U0` line numbers correct |
| Skip list (1.5) | Each default glob; config `ignore`; `linguist-generated`; manifest/plist kept |
| `.env` (1.6) | `.env`, `.env.local`, `config/.env.prod` flagged; file contents never read (spy on fs) |
| Rules (1.7) | Valid file; duplicate ID; unknown layer; prefix/layer mismatch; retired rule ignored but ID reserved; read from base |
| Layers (1.8) | Logout example → SECURITY + NAVIGATION, not UI; rule `detect` turns a layer on; override adds triggers; < 25 rules = all sent |
| ts-morph loader (1.9) | Repo with tsconfig; repo without (default allowJs); no install attempted |
| Context (1.10) | Change in small function = whole function; change in 900-line component = ±30; imports included; small file = full file |
| Signatures (1.11) | Prototype cases: unchanged callee → signature; changed callee → nothing; arrow function; barrel `index.ts`; node_modules skipped |
| Diagnostics (1.12) | Real type error reported; "Cannot find module" filtered; unchanged files ignored |
| Batching (1.13) | 44k example → 2 batches; linked files kept together; oversized file split by hunk; > 5 batches = summary-only |
| Prompt (1.14) | Snapshot with fixed test nonce; nonce collision regenerates; rules and diagnostics present |
| Provider (1.15) | Missing key → skip; 429 → retry then skip; timeout → skip; key never in URL or logs |
| Schema (1.16) | COMMIT without fixCode dropped; GUIDE without steps dropped; unknown enum dropped |
| Line mapping (1.17) | Exact match; shifted line fixed by quote; quote not found → summary; multi-line across hunks → GUIDE |
| CLI (1.18) | `--json` output parses; exit 0 on AI failure |

## Security rule coverage (T5)

| Rule | Test file | Status |
|---|---|---|
| S1 no content in logs | tests/log/index.test.ts | ✅ |
| S2 no execution | tests/context/project.test.ts | ✅ |
| S3 rules/config from base | tests/config/load.test.ts, tests/rules/load.test.ts | ✅ |
| S4 nonce boundaries | tests/prompt/prompt.test.ts | ✅ |
| S5 no `.env` reads | tests/filter/envNoRead.test.ts | ✅ |
| S6 key in header | tests/providers/gemini.test.ts | ✅ |
| S9 debug only internal | tests/config/load.test.ts | ✅ |

## Results

Add a row per task as tests are written.

| Date | Task | Tests added | Result | Notes |
|---|---|---|---|---|
| 2026-12-04 | 1.1 | tests/cli/index.test.ts (placeholder CLI exits 0) | ✅ 1/1 pass; lint, typecheck, build pass | Also verified lint fails on a floating promise and a default export |
| 2026-12-04 | 1.2 | tests/log/index.test.ts (15 tests): allowed shapes, code string / non-literal event / non-literal code rejected at compile time (`@ts-expect-error`, enforced by tsc in lint) and at runtime, malformed literals rejected, thrown error never echoes the value, error objects reduced to code+status, reduceError edge cases, stderr not stdout | ✅ 16/16 pass, lint passes | Covers S1 |
| 2026-12-04 | 1.3 | tests/config/load.test.ts (20): defaults, merge, no mutation, clear errors (wrong type, typo key, unknown layer, bad enum, zero limit, bad model ID, rulesFile outside repo, YAML line number, duplicate key), S9 debugPrompts ×3, loadConfig reads base not head or working tree (S3), bad ref, bad path. tests/git/show.test.ts (10): read at ref, missing = null, ignores working tree, resolve SHA, bad ref, option-like refs rejected | ✅ 46/46 pass, lint passes | Covers S3, S9 |
| 2026-12-04 | 1.4 | tests/git/parse.test.ts (15): all statuses incl. rename, exact paths with spaces/quotes/tabs, -U0 line numbers, missing count = 1, pure deletion hunk, header-like content inside a hunk, no-newline marker, empty added line, binary, truncated/malformed hunk, split ignores fake headers, order pairing + mismatch. tests/git/diff.test.ts (11, temp repo): modified (2 hunks), added (space + non-ASCII path), deleted, renamed with edit, binary, mode-only, empty file, three-dot excludes later base commits, no changes, bad ref, no merge base | ✅ 72/72 pass, lint passes | |
| 2026-12-05 | 1.5 | tests/filter/skipList.test.ts (58): every built-in glob group skipped incl. uppercase extensions; look-alike source files kept (`build.ts`, `distance.ts`, `map.ts`); manifest/plist kept, even inside `build/`/`Pods/`, against `ignore` and `linguist-generated`; config `ignore` with folder, without slash (any folder), dot folder, added to built-ins; linguist-generated; binary; no `+` lines; order kept. tests/git/attributes.test.ts (9): parse set/true/unset/false/unspecified, exact paths, malformed output; temp repo: base `.gitattributes` incl. nested file and `-attr`/`=false`, PR-head and working-tree changes ignored, no paths, bad ref, no `.gitattributes`. tests/filter/index.test.ts (1): end to end on a temp repo | ✅ 140/140 pass, lint passes | |
| 2026-12-05 | 1.6 | tests/filter/env.test.ts (24): `.env`, `.env.local`, `config/.env.prod`, `.ENV`, `.envrc` detected, look-alikes not; templates; added/modified/renamed flagged, deleted and templates not; all env files listed as skipped; finding shape; path never in comment text. tests/git/envFiles.test.ts (4, temp repo): diff leaves every `.env*` out, name-status lists them with status (incl. rename into `.env.local`, `.env.d/` folder not matched). tests/filter/envNoRead.test.ts (2, S5): canary secret in `.env` files never appears in any git output, result, or fs read across the whole filter pipeline, plus a control showing the check catches a leak. skipList +1 | ✅ 171/171 pass, lint passes | Covers S5 |
| 2026-12-05 | 1.7 | tests/rules/parse.test.ts (16): all fields parsed, detect trimmed, `##` inside a code fence and later bullets stay in the body, retired rule kept but not active, shipped template parses (comment example ignored), empty file, CRLF, HTML comments stripped with line numbers kept, `###` in body; errors: duplicate ID, retired ID reserved (`NAV-2` vs `NAV-02`), unknown layer / severity / status, prefix-layer mismatch, unknown prefix, missing fields + empty body, unknown / repeated field, non-rule heading, all problems in one sorted message. tests/rules/load.test.ts (6, temp repo): reads base not PR head or working tree (S3), custom path, missing file = [], invalid file error with path, path outside repo, bad ref | ✅ 193/193 pass, lint passes | Completes S3 |
| 2026-12-05 | 1.8 | tests/rules/imports.test.ts (5): JS/TS imports incl. multi-line, side-effect, re-export, require, dynamic import; Swift/Kotlin/Java/Python; non-imports ignored; no run-away match without semicolons; empty file. tests/rules/layers.test.ts (13): logout example → SECURITY + NAVIGATION, not UI/API; GENERAL always on; case-insensitive; import alone turns a layer on; LAYERS order; rule `detect` turns its layer on; config `add` adds triggers; built-ins kept, deduplicated; < threshold = all active sent; at threshold = detected + GENERAL; GENERAL kept; retired never sent; 30 rules with default threshold 25. tests/rules/select.test.ts (3, temp repo): layer from an import at head when the `+` line has no trigger; below threshold = all; no files = GENERAL only | ✅ 214/214 pass, lint passes | |
| 2026-12-05 | 1.9 | tests/context/project.test.ts (27): repo tsconfig used (strict, paths) with noEmit/allowJs forced; no tsconfig = default allowJs; invalid JSON = default; missing `extends` counted, rest kept; no files added up front; only existing code files added; symlinks to a runner file and to `.git/config`, `.git/` paths and `../` refused; in-repo symlink allowed; type check resolves imports from disk; S2: preinstall/postinstall scripts, tsconfig plugin, and code in .ts/.js never run, no node_modules or lockfile created, plus a control proving the marker check works; `isCodeFile` cases | ✅ 241/241 pass, lint passes | Covers S2 |
| 2026-12-06 | 1.10 | tests/context/build.test.ts (17): small function = whole function with JSDoc; arrow component = whole `const` statement, named; method in a 160+ line class = method; multi-line imports included; two hunks in one function merged; hunk across two functions = window; 900-line component = ±30 (61 lines); small callback in a huge component = callback; windows clamped at both ends; imports not repeated; file under 300 lines sent whole; exactly 300 not whole; non-code file = window, no imports; empty file; pure deletion anchored; CRLF; labels. tests/context/load.test.ts (2, temp repo): context per file from head; working tree differs from head → windows, `+` line text still from head | ✅ 260/260 pass, lint passes | |
| 2026-12-06 | 1.11 | tests/context/signatures.test.ts (13): `findCallSites` columns, keywords skipped, no tail match; temp repo: unchanged callee through barrel `index.ts` → signature cut before body; arrow functions end with `=>`; aliased import deduplicated; class method and interface method; skipped: changed in PR, node_modules `.d.ts`, outside repo via tsconfig `paths`, unknown; order of first call; same file: callee outside snippets sent, inside not; `astMatchesHead: false` → resolver never called; resolver null for bad position / whitespace / non-code; cap of 20 per file | ✅ 273/273 pass, lint passes | |
| 2026-12-06 | 1.12 | tests/context/diagnostics.test.ts (10): temp repo `.tsx` without node_modules: real error reported with file/line/code/message; 2307/2882/2875/7026/2591/2593/2688 dropped; unchanged (imported) file's error never reported; JS without checkJs has none; text not matching head → none; `file:line message` format. `selectDiagnostics`: outside snippets dropped; `+` lines first; repeats and dependency codes removed; cap of 10 | ✅ 283/283 pass, lint passes | |
| 2026-12-08 | 1.13 | tests/batch/estimate.test.ts (4): rounding up; grows with lines; imports / signatures / diagnostics / removed lines counted; 1,000 × 60-char lines ≈ 17k tokens. tests/batch/pack.test.ts (10): 44k tokens → 2 batches under 26k; linked files kept together (where first-fit alone would separate them); links in either direction and chained; group over budget packed per file; oversized file split by hunk into numbered parts, each within budget, signatures kept, diagnostics and hunks follow their lines; one 3,000-line snippet cut into contiguous runs with no line lost; a fitting file is not split; 6 batches with max 5 → summaryOnly, 5 → not; diff order and determinism; no files. tests/context/links.test.ts (2, temp repo): links through tsconfig alias and barrel, unchanged imports ignored | ✅ 299/299 pass, lint passes | |
| 2026-12-08 | 1.14 | tests/prompt/prompt.test.ts (13): file snapshots of system and user messages with a fixed test nonce; rules with default severity in system; diagnostics / signatures / imports / removed lines inside the boundary; rules never in user; no-rules message; S4: new random 12-hex nonce per prompt, regenerated when it appears in content (any case), fake closing boundary in code forces a new nonce, paths checked too, NonceError after repeated collisions; JSON-quoted path cannot break the boundary line; pure deletion placement (anchor, top of file) | ✅ 312/312 pass, lint passes | Covers S4 |
| 2026-12-08 | 1.15 | tests/providers/gemini.test.ts (19): request shape (system instruction, user part, JSON mime, schema ordering, temperature 0); thought parts skipped; usage tokens; 429 retried with 2 s backoff then success; 3 × 429 / 5xx → give up after 2 retries (2 s, 4 s); 400/404/401/403/timeout/network not retried and coded; non-JSON, wrong envelope, empty → coded; logs hold numbers only (S1); missing / blank key → AI_NO_KEY; S6 through the real SDK with a fake fetch: key only in `x-goog-api-key`, never in URL, logs or error messages, SDK 429 classified | ✅ pass | Covers S6 |
| 2026-12-08 | 1.16 | tests/review/schema.test.ts (10): valid comment + schemaVersion; COMMIT without fixCode dropped; GUIDE without / with empty steps dropped; unknown severity / layer / fixType dropped; bad line, startLine > line, blank title, overlong body, missing fields, non-object dropped and counted; null ruleId; comment cap; invalid envelope fails whole response; JSON Schema orders quote before line and comments before summary, ordering lists every property | ✅ pass | |
| 2026-12-08 | 1.17 | tests/review/lineMap.test.ts (10): exact match; shifted line fixed by quote (closest of two); copied labels accepted; quote not found / empty → note; context line → note; unknown path → note; valid range kept and shifted; range across hunks → COMMIT becomes GUIDE with generated step, startLine dropped; invalid range on NONE drops startLine; startLine = line | ✅ pass | |
| 2026-12-08 | 1.18 | tests/review/run.test.ts (8, temp repos, fake provider): full pipeline (comment line corrected by quote, lost quote → note, `.env` finding, skipped files, layers, stats); base rules in system prompt, code in nonce boundary, `.env` never in prompt; no key → skipped with findings kept; first-batch failure → skipped, second-batch failure → partial with earlier comments; > maxBatches → PR_TOO_LARGE, no call; nothing reviewable → no call; head not checked out flagged; invalid base rules throw. tests/cli/index.test.ts (7): help; bad args exit 2; `--json` parses, exit 0; pretty output grouped by file with fix; AI failure exit 0 with skip message (R1); bad ref / no repo exit 1; unexpected error exit 1 without echoing its message. Manual: `npm run review -- --base main` runs from the bundle; without a key prints "Sameeksha skipped: GEMINI_API_KEY is not set", exit 0 | ✅ 363/363 pass, lint passes | |
| 2026-12-09 | fix | tests/providers/gemini.test.ts (+1): the real SDK client from `createGeminiClient` calls `/v1beta/models/gemini-flash-latest:generateContent`; verified to fail when the version is set back to `v1`. S6 tests now build their client through `createGeminiClient` too | ✅ 364/364 pass, lint passes | Bug found in manual run |
| 2026-12-09 | fix | tests/cli/index.test.ts (+2): `--model gemini-2.5-flash` reaches `createProvider`, no flag keeps `gemini-flash-latest`; `../models/x`, `a/b`, `-x`, a space, 101 chars → exit 2; help lists `--model`. tests/providers/gemini.test.ts: `ai.waiting` logged before each of the 3 attempts with `attempt` and `timeoutSeconds=120` | ✅ 366/366 pass, lint passes | From manual runs |
| 2026-12-09 | fix | tests/review/schema.test.ts (+2, 5 extended): drop reasons per rule (`commitWithoutFix`, `guideWithoutSteps`, `startAfterLine`, `badSeverity`/`badLayer`/`badFixType`, `badLine`/`badTitle`/`badBody`/`badRuleId`, `notObject`, `overLimit`), counts sum to `droppedComments`; steps `1.`, `2)`, `Step 3:`, `- ` stripped once, `3.5 seconds` / `2024` / `-1` kept, a bare `1.` step drops the comment. tests/providers/gemini.test.ts: `ai.comments_dropped code=AI_COMMENTS_DROPPED badQuote=1` logged, no model text | ✅ 368/368 pass, lint passes | From manual runs |

## Manual runs (task 1.19)

Repo: linkedin-writer (plain JS Chrome extension, no `tsconfig.json`, no `ai-rules.md`, no `.github/sameeksha.yml`). Base `master` at `70be25e`. Run by Harsh with his own key; outputs checked against `git diff master...<branch>`.

### Runs

| Date | Branch (head) | Model | Files | Batches | Comments | All on + lines? | Notes |
|---|---|---|---|---|---|---|---|
| 2026-12-08 | fix/loading-state (`f7931ed`) | gemini-flash-latest | 1 | 0/1 | 0 | n/a | ❌ Gemini 404 on every call. **Bug:** SDK 3.8 defaults to API `v1`, which does not serve `-latest` aliases. Fixed in #15 (P1-55). Exit 0 with "Gemini rejected the request" (R1) |
| 2026-12-09 | all 3 branches | gemini-flash-latest | 1 each | 0/1 | 0 | n/a | 401: terminal held a revoked key. Exit 0 with "the Gemini API key was rejected" (R1) |
| 2026-12-09 | feature/copy-button (`40290d1`) | gemini-flash-latest | 1 | 0/1 | 0 | n/a | 504, 503, 504 on the 3 attempts (~4 min, no output while waiting). Retries as R4; exit 0 "Gemini is unavailable". Led to `--model` and `ai.waiting` (#16, P1-56) |
| 2026-12-09 | feature/copy-button (`40290d1`) | gemini-2.5-flash | 1 (20 hunks) | 1/1 | 0 | n/a | ✅ 1.6 s. Diff is a Prettier reflow plus `Copy` → `Copy Message`. Summary right about the reflow, missed the label rename. 0 comments is correct |
| 2026-12-09 | chore/message-change (`3e3cf5a`) | gemini-2.5-flash | 1 | 1/1 | 0 | n/a | ✅ 4.2 s. One-line loading text change; summary exact |
| 2026-12-09 | fix/loading-state (`f7931ed`) | gemini-2.5-flash | 1 | 1/1 | 0 | n/a | ⚠️ 10 s. Diff **adds** the typo `soo`; summary says it "fixes a typo", no comment |
| 2026-12-09 | test/sameeksha-review (`a6c81e6`) | gemini-2.5-flash | 1 | 1/1 | 0 | n/a | ⚠️ 2.6 s. Diff fixes `soo` but adds `personlized`; missed again |
| 2026-12-09 | test/sameeksha-review (`2937779`), planted issues with `// TEST` hints | gemini-2.5-flash | 1 (5 hunks) | 0/1 | 0 | n/a | 503 × 3, exit 0 "Gemini is unavailable" |
| 2026-12-09 | same (`2937779`) | gemini-3.5-flash | 1 (5 hunks) | 1/1 | 4 | ✅ 4/4 (`corrected=0`) | ✅ 48 s. Found all 4 planted bugs: XSS L253 BLOCKER, `=` for `===` L228 BLOCKER, API key logged L81 WARNING, missing `await` L267 WARNING. 3 one-click suggestions. Missed the typo |
| 2026-12-09 | same, hints removed (`0484953`) | gemini-3.5-flash | 1 | 1/1 | 2 (+1 dropped) | ✅ 2/2 | 28 s. Found XSS and `=`. Summary named all 4 issues but only 2 became comments; 1 comment failed the schema (reason unknown then). GUIDE steps printed "1. 1." Led to #17 (P1-57) |
| 2026-12-09 | same (`0484953`), after #17 | gemini-3.5-flash | 1 | 1/1 | 3 | ✅ 3/3 (`corrected=0`) | ✅ Found XSS, `=`, API key. Missed `await` and the typo. Steps print once; summary matches the comments |

### 10 consecutive runs (valid-JSON criterion)

2026-12-09, `test/sameeksha-review` (`0484953`, hints removed), `gemini-3.5-flash`, `--json`.

| Run | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 |
|---|---|---|---|---|---|---|---|---|---|---|
| Status | reviewed | reviewed | reviewed | reviewed | reviewed | reviewed | reviewed | reviewed | reviewed | reviewed |
| Comments kept | 4 | 3 | 3 | 3 | 3 | 3 | 3 | 4 | 3 | 3 |
| Dropped | 0 | 1 | 1 | 1 | 1 | 1 | 1 | 0 | 1 | 1 |

✅ 10/10 answers valid after zod. ⚠️ 8/10 runs dropped exactly one comment: when nothing is dropped there are 4 comments, so the model likely finds the 4th issue and the per-comment check rejects it. Checked with the `ai.comments_dropped` log over 13 more runs: 4 dropped a comment, every time `commitWithoutFix=1` (the model set `fixType: COMMIT` but sent no `fixCode`). Runs without a drop have 4 comments, so the dropped one is the missing-`await` finding. Dropping it follows D4 ("Drop: invalid schema").

### What held up

- **Pipeline end to end** on a real JS repo without a tsconfig: diff, skip list, layers, context (up to 20 hunks), batching, prompt, Gemini, zod, line mapping, printing.
- **Line mapping:** every printed comment (9 across 3 runs) was on the exact `+` line, with no correction needed.
- **R1 / R4 on real failures:** 404, 401, 503 and 504 all ended with exit 0 and a clear reason; 429/5xx retried twice with backoff, others not retried.
- **Structured output:** 17 of 17 Gemini answers parsed and passed the envelope check, including 10 in a row.

### Bugs found and fixed

| Found in | Problem | Fix |
|---|---|---|
| First real run | Every call 404: SDK used API `v1` | #15, `apiVersion: "v1beta"` (P1-55) |
| `gemini-flash-latest` overloaded | No way to switch model without a commit to the reviewed repo; long silent waits | #16, `--model` and `ai.waiting` (P1-56) |
| Hint-free run | Dropped comment with no reason; steps numbered twice | #17, `ai.comments_dropped` reasons, step prefix stripped (P1-57) |

### Quality gaps → Phase 2 eval cases

These are model-quality issues, not pipeline bugs. Each becomes an eval case in Phase 2.

1. **Typos in user-facing strings are missed** (3 of 3: `soo` twice, `personlized`). Expected: a NIT with a COMMIT fix.
2. **Summary contradicts the diff:** "fixes a typo" for a diff that adds one.
3. **Missing `await` on a promise** is found, but about half the time the model marks it `COMMIT` without `fixCode` and the comment is dropped (D4). Candidate fix: describe `fixCode` as "required when fixType is COMMIT" in the JSON schema (changes what is sent to the model: needs Harsh's approval). Measure the drop rate before and after.
4. **Logging an API key is rated WARNING**, expected BLOCKER. A SECURITY rule in `ai-rules.md` should set this; the eval should check both with and without a rule.
5. **Results vary between identical runs** (2, then 3 of 4 planted bugs at `temperature: 0`). Phase 2 scoring should run each case several times.
6. **Summary names issues that have no comment.** The critic step (`verifier`) should catch this.
7. Layer false positive: `navigator.clipboard` turns on NAVIGATION (trigger `navigator`). Harmless without rules; worth a look when rule selection matters (more than 25 rules).
