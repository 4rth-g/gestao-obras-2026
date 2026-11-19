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
  {
    ignores: [
      "dist",
      "coverage",
      "node_modules",
      "src/servidor/prisma/gerado",
      "playwright-report",
      "test-results",
    ],
  },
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

  // NestJS injeta dependências pelo tipo do construtor: esses imports precisam ser de valor.
  {
    files: [
      "src/servidor/**/*.ts",
      "src/*/boundary/http/**/*.ts",
      "src/*/infra/**/*.ts",
      "src/*/*.module.ts",
    ],
    languageOptions: {
      parserOptions: { emitDecoratorMetadata: true, experimentalDecorators: true },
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
        { type: "boundary-http", pattern: "src/*/boundary/http", capture: ["modulo"] },
        { type: "boundary-web", pattern: "src/*/boundary/web", capture: ["modulo"] },
        { type: "infra", pattern: "src/*/infra", capture: ["modulo"] },
        // Arquivos na raiz do módulo: api.ts (interface pública para os outros módulos)
        // e <modulo>.module.ts (montagem NestJS do módulo).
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
              // api.ts só deve reexportar entity/control; o <modulo>.module.ts liga boundary e infra.
              from: { element: { type: "api" } },
              allow: {
                to: {
                  element: {
                    types: ["entity", "control", "boundary-http", "infra"],
                    captured: mesmoModulo,
                  },
                },
              },
            },
            {
              // Fronteira HTTP (NestJS): pode usar os decorators de autenticação do servidor.
              from: { element: { type: "boundary-http" } },
              allow: {
                to: [
                  {
                    element: {
                      types: ["entity", "control", "boundary-http"],
                      captured: mesmoModulo,
                    },
                  },
                  { element: { type: "servidor" } },
                ],
              },
            },
            {
              // Telas: nunca importam código do servidor (iria parar no navegador).
              from: { element: { type: "boundary-web" } },
              allow: {
                to: [
                  {
                    element: {
                      types: ["entity", "control", "boundary-web"],
                      captured: mesmoModulo,
                    },
                  },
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
              allow: { to: { element: { types: ["servidor", "api"] } } },
            },
            {
              from: { element: { type: "web" } },
              allow: { to: { element: { types: ["web", "boundary-web"] } } },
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
                "pg",
                "@nestjs/*",
                "@prisma/*",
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

  // Testes de carga (k6): JavaScript executado pelo k6, com variáveis globais próprias.
  {
    files: ["testes/carga/**/*.js"],
    languageOptions: { globals: { __ENV: "readonly", __VU: "readonly", __ITER: "readonly" } },
  },

  prettier,
);
