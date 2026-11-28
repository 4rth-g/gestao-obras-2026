import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { BancoCompras } from "./compras-sql.ts";
/** Proteções físicas de reservas; executar em transação de ensaio. */
export async function validarReservasSql(db: BancoCompras) {
  const obra = `RS-${randomUUID().slice(0, 12)}`,
    deposito = randomUUID(),
    material = randomUUID(),
    etapa = randomUUID(),
    atividade = randomUUID(),
    autor = randomUUID();
  await db.query(
    "INSERT INTO obra(codigo,nome,tipo,cidade,uf,inicio_previsto,termino_previsto) VALUES($1,'Reservas SQL','residencial','Aracaju','SE','2026-01-01','2027-12-31')",
    [obra],
  );
  await db.query(
    "INSERT INTO etapa(id,obra_codigo,codigo,nome,nome_normalizado,ordem,peso,inicio_planejado,termino_planejado) VALUES($1,$2,'PEX-ETA-001','Etapa','etapa',1,1,'2026-01-01','2027-12-31')",
    [etapa, obra],
  );
  await db.query(
    "INSERT INTO atividade(id,obra_codigo,etapa_id,codigo,nome,inicio_planejado,termino_planejado,peso,prioridade,responsavel_id) VALUES($1,$2,$3,'PEX-ATI-0001','Atividade','2026-01-01','2027-12-31',1,'Normal',$4)",
    [atividade, obra, etapa, autor],
  );
  await db.query("INSERT INTO deposito(id,obra_codigo,nome) VALUES($1,$2,'Reservas SQL')", [
    deposito,
    obra,
  ]);
  await db.query(
    "INSERT INTO material(id,codigo_interno,descricao_padronizada,descricao_normalizada,unidade_estoque,categoria) VALUES($1,$2,$2,$2,'kg','Insumos')",
    [material, material.slice(0, 20)],
  );
  await db.query(
    "INSERT INTO deposito_material(deposito_id,material_id,saldo_fisico,atualizado_em) VALUES($1,$2,10,now())",
    [deposito, material],
  );
  const inserir =
    "INSERT INTO reserva_material(id,obra_codigo,deposito_id,material_id,atividade_id,quantidade_reservada,validade,responsavel_id) VALUES($1,$2,$3,$4,$5,$6,'2099-01-01',$7)";
  const reserva = randomUUID();
  await db.query(inserir, [reserva, obra, deposito, material, atividade, "9", autor]);
  await db.query("SET CONSTRAINTS ALL IMMEDIATE");
  await db.query("SET CONSTRAINTS ALL DEFERRED");
  let recusas = 0;
  async function recusar(sql: string, args: unknown[], codigo = "23514") {
    await db.query("SAVEPOINT reserva_recusa");
    await assert.rejects(
      async () => {
        await db.query(sql, args);
        await db.query("SET CONSTRAINTS ALL IMMEDIATE");
      },
      { code: codigo },
    );
    await db.query("ROLLBACK TO SAVEPOINT reserva_recusa");
    await db.query("RELEASE SAVEPOINT reserva_recusa");
    recusas++;
  }
  await recusar(inserir, [randomUUID(), obra, deposito, material, atividade, "2", autor]);
  await recusar(
    inserir,
    [randomUUID(), obra, deposito, material, randomUUID(), "1", autor],
    "23503",
  );
  await recusar(inserir, [randomUUID(), obra, deposito, material, atividade, "-1", autor]);
  await recusar(
    "UPDATE deposito_material SET saldo_fisico=8 WHERE deposito_id=$1 AND material_id=$2",
    [deposito, material],
  );
  await recusar("UPDATE reserva_material SET quantidade_atendida=10 WHERE id=$1", [reserva]);
  // Atendimento parcial consome físico e reserva juntos; o disponível permanece 1.
  await db.query(
    "UPDATE deposito_material SET saldo_fisico=6 WHERE deposito_id=$1 AND material_id=$2",
    [deposito, material],
  );
  await db.query(
    "UPDATE reserva_material SET quantidade_atendida=4,situacao='Parcialmente atendida' WHERE id=$1",
    [reserva],
  );
  await db.query("SET CONSTRAINTS ALL IMMEDIATE");
  await db.query("SET CONSTRAINTS ALL DEFERRED");
  await db.query("UPDATE reserva_material SET situacao='Cancelada' WHERE id=$1", [reserva]);
  await db.query("SET CONSTRAINTS ALL IMMEDIATE");
  assert.deepEqual(
    (
      await db.query(
        "SELECT saldo_fisico::text FROM deposito_material WHERE deposito_id=$1 AND material_id=$2",
        [deposito, material],
      )
    ).rows,
    [{ saldo_fisico: "6.0000" }],
  );
  assert.deepEqual(
    (
      await db.query("SELECT quantidade_atendida::text FROM reserva_material WHERE id=$1", [
        reserva,
      ])
    ).rows,
    [{ quantidade_atendida: "4.0000" }],
  );
  return { recusas, atendimentoParcialAtomico: true, cancelamentoPreservaAtendimento: true };
}
