import { defineConfig, devices } from "@playwright/test";

// Testes de ponta a ponta (Plano de Projeto, cap. 5: Playwright + axe-core).
// Antes: infraestrutura iniciada e migrations aplicadas. O Playwright compila a API,
// inicia sem watch e aguarda a saúde do backend e a disponibilidade da interface.
// Para testar outra instalação (ex.: Nginx em :8088): E2E_URL=http://localhost:8088 pnpm test:e2e
const alvo = process.env.E2E_URL;

export default defineConfig({
  testDir: "testes/e2e",
  fullyParallel: false,
  // Os fluxos compartilham o banco local e criam fixtures: execução sequencial.
  workers: 1,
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
        webServer: [
          {
            command: "pnpm exec tsc -p tsconfig.api.json && pnpm start",
            url: "http://127.0.0.1:3000/api/saude",
            reuseExistingServer: false,
            timeout: 120_000,
          },
          {
            command: "pnpm exec vite --port 5173 --strictPort",
            url: "http://localhost:5173",
            reuseExistingServer: false,
            timeout: 120_000,
          },
        ],
      }),
});
