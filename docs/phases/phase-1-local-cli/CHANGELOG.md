# Phase 1: Local CLI · Changelog

Append one entry per task, newest at the top. Keep it factual: what changed and where.

## Template

```md
### YYYY-MM-DD · Task 1.X: <task name>
- **PR:** #<number>
- **Added:** src/..., tests/...
- **Changed:** ...
- **Removed:** ...
- **Notes:** anything the next task should know
```

---

<!-- entries below -->

### 2026-12-04 · Task 1.1: Scaffold
- **PR:** (see branch `chore/scaffold`)
- **Added:** package.json, package-lock.json, tsconfig.json, vitest.config.ts, eslint.config.js, .prettierrc.json, .prettierignore, src/cli/index.ts, src/cli/main.ts, tests/cli/index.test.ts, src/<module>/.gitkeep for every folder in CLAUDE.md §7
- **Changed:** .gitignore (node_modules, dist, coverage, logs, .env*)
- **Notes:** `npm run lint` = tsc --noEmit + eslint + prettier --check. Build bundles src/cli/main.ts → dist/index.js (ESM, node24); dist/ is gitignored for now, Phase 3 must decide whether to commit it for the Action. `runCli` is a placeholder until 1.18. Remove each .gitkeep once its folder has real code.
