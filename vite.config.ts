import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

const portaApi = process.env.PORTA_API ?? "3000";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // Em desenvolvimento, /api vai para o servidor Fastify.
    proxy: { "/api": `http://localhost:${portaApi}` },
  },
  build: { outDir: "dist/web" },
  test: {
    include: ["src/**/*.test.{ts,tsx}"],
    // Testes de tela (.test.tsx) declaram "// @vitest-environment jsdom" no topo.
    environment: "node",
    setupFiles: ["src/web/configurarTestes.ts"],
  },
});
