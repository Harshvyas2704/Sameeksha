// Process entry point (bundled to dist/index.js). Kept separate from index.ts
// so tests can import runCli without triggering process.exit.
import { runCli } from "./index.js";

process.exitCode = runCli(process.argv.slice(2));
