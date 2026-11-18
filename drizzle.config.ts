import { defineConfig } from "drizzle-kit";

// Lê o .env, se existir (o drizzle-kit não faz isso sozinho).
try {
  process.loadEnvFile();
} catch {
  // sem .env: usa o valor padrão abaixo
}

// Cada módulo declara suas tabelas em src/<modulo>/infra/tabelas.ts.
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/*/infra/tabelas.ts",
  out: "./drizzle",
  dbCredentials: {
    url: process.env.DATABASE_URL ?? "postgres://obras:obras@localhost:5432/gestao_obras",
  },
  strict: true,
  verbose: true,
});
