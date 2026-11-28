import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { BancoCompras } from "./compras-sql.ts";
export async function validarAgendaItensSql(db: BancoCompras) {
  const obra = `FS-${randomUUID().slice(0, 12)}`,
    etapa = randomUUID(),
    atividade = randomUUID(),
    autor = randomUUID(),
    item = randomUUID();
  await db.query(
    "INSERT INTO obra(codigo,nome,tipo,cidade,uf,inicio_previsto,termino_previsto) VALUES($1,'Agenda SQL','residencial','Aracaju','SE','2026-01-01','2027-12-31')",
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
  await db.query(
    "INSERT INTO item_maquinario(id,codigo,descricao,categoria,tipo,origem,identificacao,diaria) VALUES($1::uuid,$2,'Equipamento','Obra','equipamento','proprio',($1::uuid)::text,10)",
    [item, `FER-${item}`],
  );
  const sql =
    "INSERT INTO agenda_item_maquinario(id,codigo,item_id,obra_codigo,atividade_id,tipo,inicio,fim,origem_item,chave_comando,impressao,autor_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,'proprio',$9,$10,$11)";
  const reserva = randomUUID();
  await db.query(sql, [
    reserva,
    `RFI-${reserva.slice(0, 12)}`,
    item,
    obra,
    atividade,
    "Reserva",
    "2027-01-04",
    "2027-01-08",
    randomUUID(),
    "0".repeat(64),
    autor,
  ]);
  let recusas = 0;
  async function recusar(args: unknown[], codigo = "23514") {
    await db.query("SAVEPOINT agenda_recusa");
    await assert.rejects(() => db.query(sql, args), { code: codigo });
    await db.query("ROLLBACK TO SAVEPOINT agenda_recusa");
    await db.query("RELEASE SAVEPOINT agenda_recusa");
    recusas++;
  }
  // Código de fixture curto, preservando o varchar(30) da tabela real.
  await recusar(
    [
      randomUUID(),
      "AFI-conflito",
      item,
      obra,
      atividade,
      "Alocação",
      "2027-01-08",
      "2027-01-09",
      randomUUID(),
      "0".repeat(64),
      autor,
    ],
    "23P01",
  );
  await recusar(
    [
      randomUUID(),
      "RFI-invertida",
      item,
      obra,
      atividade,
      "Reserva",
      "2027-01-10",
      "2027-01-09",
      randomUUID(),
      "0".repeat(64),
      autor,
    ],
    "22000",
  );
  await recusar(
    [
      randomUUID(),
      "RFI-sem-atividade",
      item,
      obra,
      randomUUID(),
      "Reserva",
      "2027-01-10",
      "2027-01-11",
      randomUUID(),
      "0".repeat(64),
      autor,
    ],
    "23503",
  );
  await db.query("UPDATE agenda_item_maquinario SET situacao='Substituída' WHERE id=$1", [reserva]);
  const alocacao = randomUUID();
  await db.query(sql, [
    alocacao,
    "AFI-substituicao",
    item,
    obra,
    atividade,
    "Alocação",
    "2027-01-04",
    "2027-01-08",
    randomUUID(),
    "1".repeat(64),
    autor,
  ]);
  assert.equal(
    (
      await db.query("SELECT * FROM agenda_item_maquinario WHERE item_id=$1 AND situacao='Ativa'", [
        item,
      ])
    ).rows.length,
    1,
  );
  await db.query(sql, [
    randomUUID(),
    "BFI-manutencao",
    item,
    null,
    null,
    "Bloqueio",
    "2027-02-01",
    "2027-02-10",
    randomUUID(),
    "2".repeat(64),
    autor,
  ]);
  await recusar([
    randomUUID(),
    "RFI-bloqueada",
    item,
    obra,
    atividade,
    "Reserva",
    "2027-02-01",
    "2027-02-02",
    randomUUID(),
    "0".repeat(64),
    autor,
  ]);
  async function recusarMovimento(consulta: string, args: unknown[], codigo = "23514") {
    await db.query("SAVEPOINT movimento_recusa");
    await assert.rejects(() => db.query(consulta, args), { code: codigo });
    await db.query("ROLLBACK TO SAVEPOINT movimento_recusa");
    await db.query("RELEASE SAVEPOINT movimento_recusa");
    recusas++;
  }
  await recusarMovimento(
    "UPDATE agenda_item_maquinario SET retirada_em='2027-01-09T10:00:00Z' WHERE id=$1",
    [alocacao],
  );
  await recusarMovimento(
    "UPDATE agenda_item_maquinario SET devolvida_em='2027-01-05T12:00:00Z' WHERE id=$1",
    [alocacao],
  );
  const bloqueio = randomUUID();
  await db.query(sql, [
    bloqueio,
    "BFI-retirada",
    item,
    null,
    null,
    "Bloqueio",
    "2027-01-05",
    "2027-01-06",
    randomUUID(),
    "3".repeat(64),
    autor,
  ]);
  await recusarMovimento(
    "UPDATE agenda_item_maquinario SET retirada_em='2027-01-05T10:00:00Z' WHERE id=$1",
    [alocacao],
  );
  await db.query(
    "UPDATE agenda_item_maquinario SET situacao='Concluída',encerrado_em='2027-01-05T09:00:00Z' WHERE id=$1",
    [bloqueio],
  );
  await db.query(
    "UPDATE agenda_item_maquinario SET retirada_em='2027-01-05T10:00:00Z' WHERE id=$1",
    [alocacao],
  );
  const seguinte = randomUUID();
  await db.query(sql, [
    seguinte,
    "AFI-seguinte",
    item,
    obra,
    atividade,
    "Alocação",
    "2027-03-01",
    "2027-03-02",
    randomUUID(),
    "4".repeat(64),
    autor,
  ]);
  await recusarMovimento(
    "UPDATE agenda_item_maquinario SET retirada_em='2027-03-01T10:00:00Z' WHERE id=$1",
    [seguinte],
    "23505",
  );
  await recusarMovimento("UPDATE agenda_item_maquinario SET dias_cobrados=6 WHERE id=$1", [
    alocacao,
  ]);
  await db.query(
    "UPDATE agenda_item_maquinario SET devolvida_em='2027-01-05T12:00:00Z',situacao='Concluída',dias_cobrados=2 WHERE id=$1",
    [alocacao],
  );
  await db.query(
    "UPDATE agenda_item_maquinario SET retirada_em='2027-03-01T10:00:00Z' WHERE id=$1",
    [seguinte],
  );
  assert.deepEqual(
    (
      await db.query("SELECT situacao,dias_cobrados FROM agenda_item_maquinario WHERE id=$1", [
        alocacao,
      ])
    ).rows,
    [{ situacao: "Concluída", dias_cobrados: 2 }],
  );
  return {
    recusas,
    reservaOriginalPreservada: true,
    exclusaoEntreTipos: true,
    bloqueioRespeitado: true,
    retiradaUnicaEDevolucao: true,
  };
}
