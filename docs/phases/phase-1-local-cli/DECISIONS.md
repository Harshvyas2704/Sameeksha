# Phase 1: Local CLI · Decisions

Small decisions made while building this phase, that `docs/DECISIONS.md` (D1 to D9) does not already cover.

- Number them `P1-1`, `P1-2`, ...
- A decision that would change D1 to D9 does **not** go here. Stop and ask Harsh first.

## Template

```md
### P1-X · <short title>
- **Date:** YYYY-MM-DD
- **Task:** 1.X
- **Decision:** what was chosen
- **Reason:** why, in 1 to 3 sentences
- **Alternatives considered:** what else, and why not
```

---

<!-- decisions below -->

### P1-5 · Logger shape: literal events, numeric fields, literal codes
- **Date:** 2026-12-04
- **Task:** 1.2
- **Decision:** The logger API takes an event name and an error code that must be string literals (enforced by a `string extends T ? never : T` type), plus fields that are numbers only. Runtime checks with strict patterns back this up: a bad value throws `LogShapeError`, whose message never contains the value. Caught errors go through `reduceError`, which keeps only an UPPER_SNAKE `code` and an HTTP `status`.
- **Reason:** S1 must hold even when someone passes a variable by mistake. The literal-only types catch that at compile time, and the runtime check catches `as` casts. Throwing is correct because a bad log call is a bug in Sameeksha (R2).
- **Alternatives considered:** A fixed enum of all events and codes (heavy upkeep while modules are still being written); sanitizing or truncating strings (still leaks fragments of code).

### P1-6 · Logs go to stderr through an injectable sink
- **Date:** 2026-12-04
- **Task:** 1.2
- **Decision:** The default sink writes one line per event to stderr, with keys sorted. `createLogger(sink)` lets tests and the Phase 3 Action supply their own sink.
- **Reason:** Keeps stdout clean for `--json` output, and gives deterministic lines (R5). The core stays independent of `@actions/core`.
- **Alternatives considered:** console.log (pollutes stdout); JSON log lines (harder to read in Actions logs, no benefit yet).

### P1-1 · TypeScript 6.0, not 7
- **Date:** 2026-12-04
- **Task:** 1.1
- **Decision:** Pin `typescript@~6.0.3`.
- **Reason:** typescript-eslint 8.74 (needed for typed lint rules like `no-floating-promises`, RULES C2) supports only `typescript <6.1`. TS 7 is the native Go port and its API is not yet supported by the lint tooling.
- **Alternatives considered:** TS 7 (breaks typed linting); TS 5.x (older for no gain).

### P1-2 · ESM + NodeNext modules
- **Date:** 2026-12-04
- **Task:** 1.1
- **Decision:** `"type": "module"`, `module`/`moduleResolution: nodenext`, imports use `.js` extensions. esbuild bundles to ESM `dist/index.js`.
- **Reason:** Node 24 and current deps (vitest, ESLint 10) are ESM-first; NodeNext makes tsc check imports exactly as Node resolves them.
- **Alternatives considered:** CommonJS (legacy; some deps are ESM-only).

### P1-3 · Lint enforces C1, C2, C6 without extra plugins
- **Date:** 2026-12-04
- **Task:** 1.1
- **Decision:** typescript-eslint `recommendedTypeChecked` + `no-explicit-any` (C1) + `no-floating-promises` (C2) + `no-restricted-syntax` on `ExportDefaultDeclaration` (C6, off for tool config files). `eslint-config-prettier` turns off formatting rules.
- **Reason:** Covers the code-style rules with the stack already listed; no `eslint-plugin-import` needed just for named exports.
- **Alternatives considered:** eslint-plugin-import `no-default-export` (extra dependency).

### P1-4 · Dev dependencies added
- **Date:** 2026-12-04
- **Task:** 1.1
- **Decision:** typescript ~6.0, vitest ^5, eslint ^10, @eslint/js ^10, typescript-eslint ^8, prettier ^3, eslint-config-prettier ^10, @types/node ^24, esbuild ^0.28.
- **Reason:** All in the CLAUDE.md §6 stack (or required glue for it). Major versions pinned with `^`/`~` (RULES P3). esbuild has a postinstall script, which npm 11 blocks by default; the build works without it because the platform binary comes as an optional dependency, so it was left unapproved (RULES P2).
- **Alternatives considered:** @vercel/ncc (esbuild is faster and simpler).
