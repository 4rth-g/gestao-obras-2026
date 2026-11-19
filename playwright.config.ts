import { defineConfig, devices } from "@playwright/test";

// Testes de ponta a ponta (Plano de Projeto, cap. 5: Playwright + axe-core).
// Antes: pnpm infra:up && pnpm db:migrate. O Playwright sobe "pnpm dev" se ainda não estiver rodando.
// Para testar outra instalação (ex.: Nginx em :8088): E2E_URL=http://localhost:8088 pnpm test:e2e
const alvo = process.env.E2E_URL;

export default defineConfig({
  testDir: "testes/e2e",
  fullyParallel: false,
  retries: process.env.CI ? 2 : 0,
  reporter: [["list"], ["html", { open: "never", outputFolder: "playwright-report" }]],
  use: {
    baseURL: alvo ?? "http://localhost:5173",
    locale: "pt-BR",
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  ...(alvo
    ? {}
    : {
        webServer: {
          command: "pnpm dev",
          url: "http://localhost:5173",
          reuseExistingServer: true,
          timeout: 120_000,
        },
      }),
});
