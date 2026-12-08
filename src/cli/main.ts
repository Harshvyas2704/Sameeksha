// Process entry point (bundled to dist/index.js). Kept separate from index.ts
// so tests can import runCli without starting a review.
import { runCli } from "./index.js";

process.exitCode = await runCli(process.argv.slice(2));
