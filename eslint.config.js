import js from "@eslint/js";
import { defineConfig } from "eslint/config";
import { createNodeResolver, flatConfigs } from "eslint-plugin-import-x";
import prettierRecommended from "eslint-plugin-prettier/recommended";
import tseslint from "typescript-eslint";

export default defineConfig({
  files: ["**/*.ts"],
  extends: [
    js.configs.recommended,
    flatConfigs.errors,
    flatConfigs.warnings,
    tseslint.configs.recommended,
    prettierRecommended,
  ],
  languageOptions: {
    ecmaVersion: 2020,
    sourceType: "module",
  },
  rules: {
    // Was a part of "eslint:recommended" before ESLint 9.
    "no-inner-declarations": "error",
  },
  settings: {
    "import-x/extensions": [".ts"],
    "import-x/parsers": { "@typescript-eslint/parser": [".ts"] },
    "import-x/resolver-next": [
      createNodeResolver({ extensions: [".ts", ".d.ts"] }),
    ],
  },
});
