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
