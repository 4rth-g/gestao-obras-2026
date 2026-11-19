import { defineConfig } from "prisma/config";

// Lê o .env, se existir.
try {
  process.loadEnvFile();
} catch {
  // sem .env: usa o valor padrão abaixo
}

export default defineConfig({
  schema: "prisma/schema",
  migrations: { path: "prisma/migrations" },
  datasource: {
    url: process.env.DATABASE_URL ?? "postgres://obras:obras@localhost:5432/gestao_obras",
  },
});
