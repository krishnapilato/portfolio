import js from "@eslint/js";
import astro from "eslint-plugin-astro";
import { defineConfig, globalIgnores } from "eslint/config";
import globals from "globals";
import sonarjs from "eslint-plugin-sonarjs";
import tseslint from "typescript-eslint";

export default defineConfig([
  globalIgnores(["dist", ".astro", ".lighthouseci", "playwright-report", "test-results"]),
  js.configs.recommended,
  // The strictest sets, which read the types as well as the text. Astro's own checker covers the .astro files.
  {
    files: ["**/*.ts"],
    extends: [tseslint.configs.strictTypeChecked, tseslint.configs.stylisticTypeChecked],
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    rules: { "@typescript-eslint/restrict-template-expressions": ["error", { allowNumber: true }] },
  },
  // The tests listen in on the browser by wrapping its own methods, which need no "this" until they are called.
  { files: ["e2e/**"], rules: { "@typescript-eslint/unbound-method": "off" } },
  {
    files: ["**/*.astro"],
    extends: [tseslint.configs.strict, tseslint.configs.stylistic],
  },
  astro.configs["flat/recommended"],
  // The same rules SonarLint runs in the editor; `--max-warnings 0` turns any warning into a failure.
  sonarjs.configs.recommended,
  {
    languageOptions: { globals: globals.browser },
    linterOptions: { reportUnusedDisableDirectives: "error", reportUnusedInlineConfigs: "error" },
    rules: {
      // No dynamic code, no HTML sinks: the site renders only escaped text.
      "no-eval": "error",
      "no-implied-eval": "error",
      "no-new-func": "error",
      "no-script-url": "error",
      "no-restricted-properties": ["error",
        { property: "innerHTML", message: "Render text with textContent or in an Astro template." },
        { property: "outerHTML", message: "Render text with textContent or in an Astro template." },
        { object: "document", property: "write", message: "document.write is not allowed." },
      ],
      "no-restricted-syntax": ["error",
        { selector: "CallExpression[callee.property.name='insertAdjacentHTML']", message: "HTML insertion is not allowed." },
      ],
      "astro/no-set-html-directive": "error",
      "astro/no-unsafe-inline-scripts": "error",
      eqeqeq: "error",
    },
  },
]);
