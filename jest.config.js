// Jest (Plano de Projeto, cap. 5). Testes ficam ao lado do código: *.test.ts e *.test.tsx.
// Testes de tela declaram "@jest-environment jsdom" no comentário do topo.
/** @type {import("jest").Config} */
export default {
  testMatch: ["<rootDir>/src/**/*.test.{ts,tsx}"],
  testEnvironment: "node",
  moduleNameMapper: { "\\.css$": "<rootDir>/testes/estilo-vazio.ts" },
  extensionsToTreatAsEsm: [".ts", ".tsx"],
  transform: {
    "^.+\\.tsx?$": ["ts-jest", { useESM: true, tsconfig: "tsconfig.jest.json" }],
  },
  setupFilesAfterEnv: ["<rootDir>/src/web/configurarTestes.ts"],
};
