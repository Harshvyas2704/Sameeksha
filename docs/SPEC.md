# Sameeksha: Product Specification

**Sameeksha** (समीक्षा) means "review" in Sanskrit. It is an AI pull request review assistant that runs as a GitHub Action.

Version: 2.0 (revised after design review). Detailed reasoning for every choice is in `docs/DECISIONS.md` (referenced as D1 to D9).

---

## 1. Vision

An automated **senior engineer pre-review** for multi-stack teams, not a noisy linter.

- Enforces each repository's own standards across architectural layers (Security, API, UI, Navigation).
- Catches runtime edge cases and security risks that linters and compilers miss.
- Offers 1-click GitHub suggestions for simple fixes, and step-by-step guidance for bigger ones.
- Stores nothing: no database, no copy of the code.

## 2. Why not existing tools

1. **Cost:** commercial tools charge per developer per month, which adds up for a mid-sized team.
2. **Data exposure:** client contracts may restrict sending code to third-party SaaS. Sameeksha uses a key the code owner controls (D1).
3. **Comment spam:** tools that over-comment get ignored. Sameeksha caps inline comments (D4).
4. **Rigid rules:** big YAML configs nobody maintains. Sameeksha uses a short markdown rules file that grows from real review feedback (D6, D7).

## 3. Principles

| Principle | What it means in practice |
|---|---|
| Signal over volume | All BLOCKERs, max 3 WARNINGs inline, rest collapsed. An empty review is a good review. |
| Deterministic where possible | Line validation, layer detection, skip lists, `.env` checks, and caps are plain code, not AI. |
| Stateless | GitHub is the storage: hidden markers in comments, PR history, issues. |
| Bring your own key | The tool ships with no key. The code owner's key, the code owner's terms. |
| Safe when fooled | If the model is tricked, the worst case is a missed issue or one bad comment (D8). |
| Compiler first | Type errors come from the TypeScript compiler (via ts-morph). The AI reviews logic, architecture, and conventions. |

## 4. Cost and privacy (corrected)

- **Cost:** near zero.
  - Pilot: Gemini free tier on internal (non-client) repos.
  - Production: a paid Gemini key. A review of ~20k input + ~2k output tokens costs a few cents on a Flash-class model, so roughly tens of dollars per month for 1,000 reviews. Check current pricing before quoting numbers.
  - GitHub Actions minutes: a review job takes about a minute. Private repos draw from the plan's included minutes.
- **Privacy:**
  - No training on content on the **paid** tier. The free tier may use content to improve Google's products, so it is for non-client repos only (`dataPolicy: internal`).
  - Code is read on the runner VM, which GitHub deletes after the run.
  - Logs contain numbers only (D8).
  - Paid-tier requests may be logged by Google for a limited time for abuse detection. Do not claim "zero retention" anywhere.
- **Rate limits:** depend on the model and the account tier, and change over time. They are configuration, not constants.

## 5. Prerequisites for a team

1. Code is merged through **pull requests** on GitHub, not local merges.
2. Recommended: branch protection "Require a pull request before merging" on the default branch.
3. For the rule loop approval gate: `CODEOWNERS` + "Require review from Code Owners". This needs a paid GitHub plan for private repos.
4. A Gemini API key stored as an org or repo secret.

## 6. Architecture

### 6.1 Components

```
GitHub Action (node24)
 ├── config        load .github/sameeksha.yml + defaults
 ├── git           git diff -U0 base...head, parse hunks, +lines
 ├── filter        skip list, linguist-generated, .env detection
 ├── rules         read ai-rules.md from BASE branch, validate, detect layers, select rules
 ├── context       ts-morph: enclosing block, imports, signatures, diagnostics
 ├── batch         token estimate, pack, keep linked files together, split, cap
 ├── prompt        instructions + rules + code in nonce boundaries
 ├── providers     ReviewProvider interface → gemini.ts
 ├── review        zod validation, line mapping, critic filter, verifier, caps
 ├── github        render comments, fingerprints, markers, post review, summary, resolve
 └── log           numbers-only logging wrapper
```

Two interfaces keep the core swappable:
- `ReviewProvider.review(input) → ReviewResult` (D1)
- `SymbolResolver.resolve(file, line, column) → Signature | null` (D3; ts-morph now, LSP later)

### 6.2 Workflows in a project repo

| Workflow | Trigger | Permissions | Job |
|---|---|---|---|
| Review | `pull_request`: opened, synchronize, ready_for_review | contents: read, pull-requests: write | Review the push, post/update review and summary |
| Commands | `issue_comment`, `pull_request_review_comment` containing `/rule` | contents: write, pull-requests: write | Draft rule, open rule PR |
| Report | `schedule` (weekly) | contents: read, pull-requests: read, issues: write | Compute metrics, post report issue |

`/ai-ignore` replies are read by the Review workflow on the next push.

## 7. End-to-end flow

```mermaid
sequenceDiagram
    autonumber
    actor Dev as Developer
    participant GH as GitHub
    participant S as Sameeksha (Action)
    participant AI as Gemini
    actor Lead as Tech Lead

    Dev->>GH: Push branch, open PR
    GH->>S: pull_request event
    S->>S: git diff base...head, skip list, .env check
    S->>S: Read ai-rules.md from base, detect layers
    S->>S: Build context (ts-morph), batch, nonce-wrap
    S->>AI: Review request (structured JSON)
    AI-->>S: ReviewResult
    S->>S: zod, line/quote check, critic, verifier, caps
    S->>GH: One review (COMMENT) + summary
    Dev->>GH: Commit suggestion / push fix / /ai-ignore
    GH->>S: synchronize event
    S->>S: Review only new commits, skip known fingerprints
    S->>GH: Resolve fixed threads, edit summary
    Lead->>GH: Review pre-checked PR, merge
```

## 8. Review output

### 8.1 Schema

See D4. The model returns `ReviewResult` (summary + comments). Each comment has `path, quote, line, startLine?, severity, layer, ruleId, title, body, fixType, fixCode?, fixSteps?`.

### 8.2 How comments look on GitHub

COMMIT fix:
````md
**⚠️ WARNING: Stack not reset on logout**
After removing the token, the user can press back and return to ProfileScreen.
```suggestion
await AsyncStorage.removeItem("token");
navigation.reset({ index: 0, routes: [{ name: "Login" }] });
```
<sub>Rule NAV-02 · Sameeksha</sub>
<!-- sameeksha fp=a1b2c3 rule=NAV-02 sev=WARNING fix=COMMIT layer=NAVIGATION -->
````

GUIDE fix:
````md
**🛑 BLOCKER: Token stored unencrypted**
AsyncStorage is plain text on the device.

**How to fix:**
1. Install `react-native-keychain`.
2. Replace `AsyncStorage.setItem("token", t)` with `Keychain.setGenericPassword("token", t)`.
3. Update logout to call `Keychain.resetGenericPassword()`.
4. Migrate existing users' tokens once, then delete the old value.

```ts
await Keychain.setGenericPassword("token", token);
```
<sub>Rule SEC-02 · Sameeksha</sub>
<!-- sameeksha fp=d4e5f6 rule=SEC-02 sev=BLOCKER fix=GUIDE layer=SECURITY -->
````

### 8.3 Summary comment

```md
## Sameeksha review
Changes logout to clear the token. Touches: Security, Navigation.

🛑 1 blocker · ⚠️ 2 warnings inline

<details><summary>3 more notes</summary>
- `src/ui/Card.tsx:22` NITPICK: ...
- `src/api/user.ts:40` WARNING: ...
- (line not found) GENERAL: ...
</details>

Dismissed: none

<!-- sameeksha last_sha=9f8e7d2 tokens=18340 ms=3200 reviews_today=2 -->
```

## 9. Configuration

`.github/sameeksha.yml` in the project repo. Every field is optional.

```yaml
model: gemini-flash-latest      # exact ID from AI Studio
dataPolicy: internal            # internal | client
rulesFile: ai-rules.md
ignore:                         # added to the built-in skip list
  - "src/generated/**"
layers:
  NAVIGATION:
    add: ["router.push", "expo-router"]
limits:
  tokenBudget: 26000
  maxBatches: 5
  maxWarningsInline: 3
  maxBlockersInline: 10
  ruleFilterThreshold: 25
  maxReviewsPerPrPerDay: 20
verifier: true
debugPrompts: false             # only honored when dataPolicy is internal
```

## 10. Rules and the memory loop

- Each repo has its own `ai-rules.md` (format in D6). Start with 5 to 8 high-impact rules. A template is in `templates/ai-rules.md`.
- Layer detection decides which rules apply (D6).
- Rules grow through `/rule <text>` on any PR (D7):
  1. Bot drafts the rule, assigns an ID, checks for duplicates.
  2. Bot opens a rule PR immediately.
  3. Tech lead (code owner) edits and merges, or closes.
- Rules are read from the base branch only. A PR cannot change the rules it is reviewed against.

## 11. Re-reviews and dismissals

See D5. Summary:
- Every push reviews only new commits.
- Fingerprints prevent duplicate comments.
- Fixed issues are resolved automatically with "✅ Fixed in <sha>".
- `/ai-ignore [reason]` dismisses a comment for this PR; it is listed in the summary.
- `// sameeksha-ignore <ruleId>: <reason>` skips a rule on the next line permanently.

## 12. Security

See D8. Summary: nonce boundaries, injection phrase scan, COMMIT fix safety check, numbers-only logs, key in header, no execution of repo code, comment commands limited to repo members, per-PR daily limit, fork PRs skipped.

## 13. Quality and metrics

See D9. Summary: eval set with targets before launch; live testing with collaborators; weekly report issue with per-rule health after launch.

## 14. Non-goals (v1)

- Approving, requesting changes, or merging PRs.
- Running tests, builds, or any code from the reviewed repo.
- Languages other than TS/JS for cross-file context (other languages still get diff-level review).
- A hosted server, dashboard, or database.
- Company-wide reports across repos.

## 15. Roadmap

See `docs/ROADMAP.md`. Six phases: Local CLI → Quality → GitHub Action → Re-reviews → Rule learning → Metrics and pilot.
