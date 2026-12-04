import { defineConfig } from "vitest/config";

// Default export is required by vitest; allowed for config files in eslint.config.js.
export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
  },
});
