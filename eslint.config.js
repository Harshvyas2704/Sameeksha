// @ts-check
import js from "@eslint/js";
import tseslint from "typescript-eslint";
import prettier from "eslint-config-prettier";

export default tseslint.config(
  { ignores: ["dist/", "coverage/", "node_modules/", "docs/", "evals/", "templates/"] },
  js.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        projectService: { allowDefaultProject: ["eslint.config.js"] },
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      // RULES C2: no floating promises.
      "@typescript-eslint/no-floating-promises": "error",
      // RULES C1: no `any` (use an eslint-disable comment with a reason if truly needed).
      "@typescript-eslint/no-explicit-any": "error",
      // Leading underscore marks an intentionally unused parameter.
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      // RULES C6: named exports only.
      "no-restricted-syntax": [
        "error",
        {
          selector: "ExportDefaultDeclaration",
          message: "Use named exports only (RULES C6).",
        },
      ],
    },
  },
  {
    // Tool config files must use a default export.
    files: ["*.config.ts", "eslint.config.js"],
    rules: { "no-restricted-syntax": "off" },
  },
  prettier,
);
