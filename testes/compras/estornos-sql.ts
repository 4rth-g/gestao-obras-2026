import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { BancoCompras } from "./compras-sql.ts";
export async function validarEstornosSql(db: BancoCompras) {
  const obra = `ES-${randomUUID().slice(0, 12)}`,
    outra = `ES-${randomUUID().slice(0, 12)}`,
    original = randomUUID(),
    autor = randomUUID();
  for (const codigo of [obra, outra])
    await db.query(
      "INSERT INTO obra(codigo,nome,tipo,cidade,uf,inicio_previsto,termino_previsto) VALUES($1,'Estornos SQL','residencial','Aracaju','SE','2026-01-01','2027-12-31')",
      [codigo],
    );
  const sql =
    "INSERT INTO custo(id,codigo,obra_codigo,chave_origem,impressao,origem,categoria,situacao,data_fato,valor,estornado_id,autor_id,justificativa) VALUES($1,$2,$3,$4,$5,'Orçamento',$6,'Realizado','2026-11-26',$7,$8,$9,$10)";
  await db.query(sql, [
    original,
    `CUS-${original}`,
    obra,
    `original:${original}`,
    "0".repeat(64),
    "Materiais",
    "10",
    null,
    null,
    null,
  ]);
  const estorno = randomUUID();
  await db.query(sql, [
    estorno,
    `EST-${estorno}`,
    obra,
    `estorno:${estorno}`,
    "1".repeat(64),
    "Materiais",
    "-6",
    original,
    autor,
    "Correção parcial",
  ]);
  await db.query("SET CONSTRAINTS ALL IMMEDIATE");
  await db.query("SET CONSTRAINTS ALL DEFERRED");
  let recusas = 0;
  async function recusar(args: unknown[], codigo = "23514") {
    await db.query("SAVEPOINT estorno_recusa");
    await assert.rejects(
      async () => {
        await db.query(sql, args);
        await db.query("SET CONSTRAINTS ALL IMMEDIATE");
      },
      { code: codigo },
    );
    await db.query("ROLLBACK TO SAVEPOINT estorno_recusa");
    await db.query("RELEASE SAVEPOINT estorno_recusa");
    recusas++;
  }
  await recusar([
    randomUUID(),
    "EST-excesso",
    obra,
    "estorno:excesso",
    "2".repeat(64),
    "Materiais",
    "-4.01",
    original,
    autor,
    "Correção",
  ]);
  await recusar(
    [
      randomUUID(),
      "EST-outra-obra",
      outra,
      "estorno:outra",
      "2".repeat(64),
      "Materiais",
      "-1",
      original,
      autor,
      "Correção",
    ],
    "23503",
  );
  await recusar([
    randomUUID(),
    "EST-sem-justificativa",
    obra,
    "estorno:sem-justificativa",
    "2".repeat(64),
    "Materiais",
    "-1",
    original,
    autor,
    null,
  ]);
  await recusar([
    randomUUID(),
    "EST-categoria",
    obra,
    "estorno:categoria",
    "2".repeat(64),
    "Serviços",
    "-1",
    original,
    autor,
    "Correção",
  ]);
  await recusar([
    randomUUID(),
    "EST-estorno-de-estorno",
    obra,
    "estorno:estorno",
    "2".repeat(64),
    "Materiais",
    "-1",
    estorno,
    autor,
    "Correção",
  ]);
  assert.deepEqual((await db.query("SELECT valor::text FROM custo WHERE id=$1", [original])).rows, [
    { valor: "10.00" },
  ]);
  assert.deepEqual(
    (await db.query("SELECT sum(valor)::text AS valor FROM custo WHERE obra_codigo=$1", [obra]))
      .rows,
    [{ valor: "4.00" }],
  );
  return { recusas, originalPreservado: true, saldoParcialCorreto: true };
}
