import { it } from "node:test";
import { readFile, readdir } from "node:fs/promises";
import { Client } from "pg";
import { validarMedicoesSql } from "./medicoes-sql.ts";

const url = process.env.CONTROLE_TEST_DATABASE_URL;
it(
  "PostgreSQL: medição, evidências, imutabilidade, vínculos, limites e rollback",
  { skip: !url },
  async () => {
    const db = new Client({ connectionString: url });
    await db.connect();
    try {
      await db.query("BEGIN");
      const esquema = `ctl_teste_${crypto.randomUUID().replaceAll("-", "")}`;
      await db.query(`CREATE SCHEMA "${esquema}"`);
      await db.query(`SET LOCAL search_path TO "${esquema}",public`);
      const migrations = new URL("../../prisma/migrations/", import.meta.url);
      for (const p of (await readdir(migrations)).filter((p) => /^\d/.test(p)).sort())
        await db.query(await readFile(new URL(`${p}/migration.sql`, migrations), "utf8"));
      await validarMedicoesSql(db);
    } finally {
      await db.query("ROLLBACK");
      await db.end();
    }
  },
);
