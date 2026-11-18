// ESLint: erros de código + regras de arquitetura (camadas BCE do guia de TS/React).
import { defineConfig } from "eslint/config";
import js from "@eslint/js";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import boundaries from "eslint-plugin-boundaries";
import prettier from "eslint-config-prettier";
import globals from "globals";

const mesmoModulo = { modulo: "{{ from.element.captured.modulo }}" };

export default defineConfig(
  { ignores: ["dist", "coverage", "drizzle", "node_modules"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.{ts,tsx}"],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
    },
  },

  // React (telas)
  {
    files: ["src/**/*.tsx"],
    plugins: { "react-hooks": reactHooks, "react-refresh": reactRefresh },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "react-refresh/only-export-components": ["warn", { allowConstantExport: true }],
    },
  },

  // Arquitetura: quem pode importar quem
  {
    files: ["src/**/*.{ts,tsx}"],
    plugins: { boundaries },
    settings: {
      "boundaries/include": ["src/**/*"],
      "boundaries/elements": [
        { type: "compartilhado", pattern: "src/compartilhado" },
        { type: "servidor", pattern: "src/servidor" },
        { type: "web", pattern: "src/web" },
        { type: "entity", pattern: "src/*/entity", capture: ["modulo"] },
        { type: "control", pattern: "src/*/control", capture: ["modulo"] },
        { type: "boundary", pattern: "src/*/boundary", capture: ["modulo"] },
        { type: "infra", pattern: "src/*/infra", capture: ["modulo"] },
        // Arquivos na raiz do módulo (src/<modulo>/api.ts): a interface pública do módulo.
        { type: "api", pattern: "src/*", capture: ["modulo"] },
      ],
    },
    rules: {
      "boundaries/no-unknown-files": "error",
      "boundaries/dependencies": [
        "error",
        {
          default: "disallow",
          message:
            "{{ from.element.types.[0] }} de '{{ from.element.captured.modulo }}' não pode importar {{ to.element.types.[0] }} de '{{ to.element.captured.modulo }}'. Veja CONTRIBUTING.md (camadas BCE).",
          policies: [
            { allow: { to: { element: { type: "compartilhado" } } } },
            {
              from: { element: { type: "compartilhado" } },
              allow: { to: { element: { type: "compartilhado" } } },
            },
            {
              from: { element: { type: "entity" } },
              allow: { to: { element: { type: "entity", captured: mesmoModulo } } },
            },
            {
              from: { element: { type: "control" } },
              allow: {
                to: [
                  { element: { types: ["entity", "control"], captured: mesmoModulo } },
                  { element: { type: "api" } },
                ],
              },
            },
            {
              from: { element: { type: "api" } },
              allow: { to: { element: { types: ["entity", "control"], captured: mesmoModulo } } },
            },
            {
              from: { element: { type: "boundary" } },
              allow: {
                to: [
                  { element: { types: ["entity", "control", "boundary"], captured: mesmoModulo } },
                  { element: { type: "web" } },
                ],
              },
            },
            {
              from: { element: { type: "infra" } },
              allow: {
                to: [
                  { element: { types: ["entity", "control", "infra"], captured: mesmoModulo } },
                  { element: { type: "servidor" } },
                ],
              },
            },
            {
              from: { element: { type: "servidor" } },
              allow: { to: { element: { types: ["servidor", "boundary", "infra", "control"] } } },
            },
            {
              from: { element: { type: "web" } },
              allow: { to: { element: { types: ["web", "boundary"] } } },
            },
          ],
        },
      ],
    },
  },

  // entity e control não falam com tela, banco, rede nem arquivos
  {
    files: ["src/*/entity/**/*.{ts,tsx}", "src/*/control/**/*.{ts,tsx}", "src/compartilhado/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "react",
                "react-*",
                "react/*",
                "fastify",
                "pg",
                "drizzle-orm",
                "drizzle-orm/*",
                "@aws-sdk/*",
                "node:*",
              ],
              message:
                "entity e control são TypeScript puro: tela, banco e rede ficam em boundary/ e infra/.",
            },
          ],
        },
      ],
    },
  },

  prettier,
);
