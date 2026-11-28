import { validarLotesMateriaisSql } from "./lotes-materiais-sql.ts";
import { validarLote3Sql } from "./lote3-sql.ts";
import { it } from "node:test";
import { Client } from "pg";
import { validarComprasSql } from "./compras-sql.ts";
import { validarReservasSql } from "./reservas-sql.ts";
import { validarAgendaItensSql } from "./agenda-itens-sql.ts";
import { validarEstornosSql } from "./estornos-sql.ts";

// Exige escolha explícita de banco já migrado. Não aplica migrations nem carrega .env sozinho.
const url =
  process.env.COMPRAS_TEST_DATABASE_URL ??
  (process.env.COMPRAS_TEST_USAR_DATABASE_URL === "1" ? process.env.DATABASE_URL : undefined);
it(
  "PostgreSQL: compras, reservas, movimentos de maquinário e estornos",
  { skip: !url },
  async () => {
    const db = new Client({ connectionString: url });
    await db.connect();
    try {
      await db.query("BEGIN");
      await validarComprasSql(db);
      await validarReservasSql(db);
      await validarAgendaItensSql(db);
      await validarEstornosSql(db);
      await validarLote3Sql(db);
      await validarLotesMateriaisSql(db);
    } finally {
      try {
        await db.query("ROLLBACK");
      } finally {
        await db.end();
      }
    }
  },
);
