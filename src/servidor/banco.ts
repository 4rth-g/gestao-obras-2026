import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";

export function conectarBanco(url: string) {
  const pool = new pg.Pool({ connectionString: url });
  return drizzle(pool);
}

export type Banco = ReturnType<typeof conectarBanco>;
