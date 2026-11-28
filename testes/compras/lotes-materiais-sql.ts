import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { BancoCompras } from "./compras-sql.ts";
/** Mesma bateria roda no PostgreSQL escolhido pelo responsável e no ensaio PGlite. */
export async function validarLotesMateriaisSql(db: BancoCompras) {
  await db.query("SET CONSTRAINTS ALL DEFERRED");
  const obra = `LV-${randomUUID().slice(0, 12)}`,
    autor = randomUUID(),
    etapa = randomUUID(),
    atividade = randomUUID();
  const a = randomUUID(),
    b = randomUUID(),
    mat = randomUUID(),
    custo = randomUUID();
  await db.query(
    "INSERT INTO obra(codigo,nome,tipo,cidade,uf,inicio_previsto,termino_previsto) VALUES($1,'Lotes SQL','residencial','Aracaju','SE','2026-01-01','2027-12-31')",
    [obra],
  );
  await db.query(
    "INSERT INTO etapa(id,obra_codigo,codigo,nome,nome_normalizado,ordem,peso,inicio_planejado,termino_planejado) VALUES($1,$2,'PEX-ETA-001','Etapa','etapa',1,1,'2026-01-01','2027-12-31')",
    [etapa, obra],
  );
  await db.query(
    "INSERT INTO atividade(id,obra_codigo,etapa_id,codigo,nome,inicio_planejado,termino_planejado,peso,prioridade,responsavel_id) VALUES($1,$2,$3,'PEX-ATI-0001','Consumo','2026-01-01','2027-12-31',1,'Normal',$4)",
    [atividade, obra, etapa, autor],
  );
  await db.query(
    "INSERT INTO deposito(id,obra_codigo,nome) VALUES($1,$3,'Origem'),($2,$3,'Destino')",
    [a, b, obra],
  );
  await db.query(
    "INSERT INTO material(id,codigo_interno,descricao_padronizada,descricao_normalizada,unidade_estoque,categoria) VALUES($1,$2,$2,$2,'kg','Insumos')",
    [mat, mat.slice(0, 20)],
  );
  await db.query(
    "INSERT INTO custo(id,codigo,obra_codigo,chave_origem,impressao,origem,categoria,situacao,data_fato,valor) VALUES($1,$2,$3,$2,$4,'Compras','Materiais','Realizado','2026-11-27',0.02)",
    [custo, `CUS-${custo}`, obra, "0".repeat(64)],
  );
  await db.query(
    "INSERT INTO deposito_material(deposito_id,material_id,saldo_fisico,atualizado_em) VALUES($1,$2,3,now())",
    [a, mat],
  );
  await db.query(
    "INSERT INTO movimentacao_material(id,obra_codigo,tipo,material_id,deposito_origem_id,quantidade,saldo_resultante,responsavel_id,custo_aquisicao_id,valor_aquisicao) VALUES($1,$2,'Entrada',$3,$4,3,3,$5,$6,0.02)",
    [randomUUID(), obra, mat, a, autor, custo],
  );
  const transferencia = randomUUID();
  await db.query(
    "UPDATE deposito_material SET saldo_fisico=2 WHERE deposito_id=$1 AND material_id=$2",
    [a, mat],
  );
  await db.query(
    "INSERT INTO movimentacao_material(id,obra_codigo,tipo,material_id,deposito_origem_id,deposito_destino_id,quantidade,responsavel_id,confirmada_recebimento) VALUES($1,$2,'Transferencia',$3,$4,$5,1,$6,false)",
    [transferencia, obra, mat, a, b, autor],
  );
  assert.equal(
    (await db.query("SELECT count(*)::int AS n FROM lote_material WHERE deposito_id=$1", [b]))
      .rows[0]!.n,
    0,
  );
  await db.query(
    "UPDATE movimentacao_material SET confirmada_recebimento=true,confirmada_por_id=$2,confirmada_em=now() WHERE id=$1",
    [transferencia, autor],
  );
  await db.query(
    "INSERT INTO deposito_material(deposito_id,material_id,saldo_fisico,atualizado_em) VALUES($1,$2,1,now())",
    [b, mat],
  );
  const filho = (
    await db.query(
      "SELECT valor_total::text AS valor,custo_id::text AS custo,lote_origem_id::text AS pai FROM lote_material WHERE deposito_id=$1",
      [b],
    )
  ).rows[0]!;
  assert.equal(filho.valor, "0.01");
  assert.equal(filho.custo, custo);
  assert.ok(filho.pai);
  const valores: string[] = [];
  let primeiraSaida = "",
    primeiroLote = "";
  for (const dep of [a, a, b]) {
    const mov = randomUUID();
    await db.query(
      "UPDATE deposito_material SET saldo_fisico=saldo_fisico-1 WHERE deposito_id=$1 AND material_id=$2",
      [dep, mat],
    );
    await db.query(
      "INSERT INTO movimentacao_material(id,obra_codigo,tipo,material_id,deposito_origem_id,quantidade,atividade_id,responsavel_id) VALUES($1,$2,'Saida',$3,$4,1,$5,$6)",
      [mov, obra, mat, dep, atividade, autor],
    );
    const consumo = (
      await db.query(
        "SELECT lote_id::text AS lote,valor::text AS valor FROM consumo_lote WHERE movimentacao_id=$1",
        [mov],
      )
    ).rows[0]!;
    valores.push(String(consumo.valor));
    if (!primeiraSaida) {
      primeiraSaida = mov;
      primeiroLote = String(consumo.lote);
    }
    await db.query(
      "INSERT INTO apropriacao_material(movimentacao_id,lote_id,custo_id,obra_codigo,etapa_id,atividade_id,quantidade,valor) VALUES($1,$2,$3,$4,$5,$6,1,$7)",
      [mov, consumo.lote, custo, obra, etapa, atividade, consumo.valor],
    );
  }
  assert.deepEqual(valores, ["0.00", "0.01", "0.01"]);
  assert.equal(
    (
      await db.query(
        "SELECT sum(valor)::text AS total FROM apropriacao_material WHERE obra_codigo=$1",
        [obra],
      )
    ).rows[0]!.total,
    "0.02",
  );
  assert.equal(
    (await db.query("SELECT sum(valor)::text AS total FROM custo WHERE obra_codigo=$1", [obra]))
      .rows[0]!.total,
    "0.02",
  );
  await db.query("SET CONSTRAINTS ALL IMMEDIATE");
  await db.query("SET CONSTRAINTS ALL DEFERRED");
  let recusas = 0;
  async function recusar(sql: string, args: unknown[] = []) {
    await db.query("SAVEPOINT lote_recusa");
    await assert.rejects(async () => {
      await db.query(sql, args);
      await db.query("SET CONSTRAINTS ALL IMMEDIATE");
    });
    await db.query("ROLLBACK TO SAVEPOINT lote_recusa");
    await db.query("RELEASE SAVEPOINT lote_recusa");
    recusas++;
  }
  await recusar(
    "INSERT INTO apropriacao_material(movimentacao_id,lote_id,custo_id,obra_codigo,etapa_id,atividade_id,quantidade,valor) VALUES($1,$2,$3,$4,$5,$6,1,0)",
    [primeiraSaida, primeiroLote, custo, obra, etapa, atividade],
  );
  await recusar("UPDATE apropriacao_material SET valor=1 WHERE obra_codigo=$1", [obra]);
  await recusar("DELETE FROM consumo_lote WHERE movimentacao_id=$1", [primeiraSaida]);
  await recusar("UPDATE lote_material SET quantidade_restante=1 WHERE id=$1", [primeiroLote]);
  await recusar(
    "UPDATE lote_material SET custo_id=NULL,valor_total=NULL,valor_restante=NULL WHERE id=$1",
    [primeiroLote],
  );
  await db.query(
    "INSERT INTO entrega_saida_material(movimentacao_id,obra_codigo,atividade_id,material_id,quantidade,situacao) VALUES($1,$2,$3,$4,1,'Apropriada')",
    [primeiraSaida, obra, atividade, mat],
  );
  await db.query(
    "INSERT INTO registro_apropriacao_saida(movimentacao_id,impressao) VALUES($1,$2)",
    [primeiraSaida, "2".repeat(64)],
  );
  assert.equal(
    (
      await db.query(
        "SELECT count(*)::int AS n FROM pendencia_valoracao_material WHERE movimentacao_id=$1",
        [primeiraSaida],
      )
    ).rows[0]!.n,
    0,
  );
  // Inserção incompatível e conservação com valores fracionários reais.
  const m2 = randomUUID();
  await db.query(
    "INSERT INTO material(id,codigo_interno,descricao_padronizada,descricao_normalizada,unidade_estoque,categoria) VALUES($1,$2,$2,$2,'kg','Insumos')",
    [m2, m2.slice(0, 20)],
  );
  await db.query(
    "INSERT INTO deposito_material(deposito_id,material_id,saldo_fisico,atualizado_em) VALUES($1,$2,1,now())",
    [a, m2],
  );
  await db.query(
    "INSERT INTO movimentacao_material(id,obra_codigo,tipo,material_id,deposito_origem_id,quantidade,responsavel_id) VALUES($1,$2,'Entrada',$3,$4,1,$5)",
    [randomUUID(), obra, m2, a, autor],
  );
  const manual = randomUUID();
  await db.query(
    "UPDATE deposito_material SET saldo_fisico=0.9995 WHERE deposito_id=$1 AND material_id=$2",
    [a, m2],
  );
  await db.query(
    "INSERT INTO movimentacao_material(id,obra_codigo,tipo,material_id,deposito_origem_id,quantidade,atividade_id,responsavel_id) VALUES($1,$2,'Saida',$3,$4,0.0005,$5,$6)",
    [manual, obra, m2, a, atividade, autor],
  );
  const semValor = (
    await db.query(
      "SELECT quantidade::text AS quantidade,valor FROM consumo_lote WHERE movimentacao_id=$1",
      [manual],
    )
  ).rows[0]!;
  assert.equal(semValor.quantidade, "0.0005");
  assert.equal(semValor.valor, null);
  const lid = (
    await db.query("SELECT lote_id FROM consumo_lote WHERE movimentacao_id=$1", [manual])
  ).rows[0]!.lote_id;
  await recusar(
    "INSERT INTO apropriacao_material(movimentacao_id,lote_id,custo_id,obra_codigo,etapa_id,atividade_id,quantidade,valor) VALUES($1,$2,$3,$4,$5,$6,0.0005,0)",
    [manual, lid, custo, obra, etapa, atividade],
  );
  await db.query(
    "INSERT INTO entrega_saida_material(movimentacao_id,obra_codigo,atividade_id,material_id,quantidade) VALUES($1,$2,$3,$4,0.0005)",
    [manual, obra, atividade, m2],
  );
  await recusar("INSERT INTO registro_apropriacao_saida(movimentacao_id,impressao) VALUES($1,$2)", [
    manual,
    "1".repeat(64),
  ]);
  await db.query(
    "INSERT INTO pendencia_valoracao_material(movimentacao_id,obra_codigo,atividade_id,material_id,quantidade,impressao) VALUES($1,$2,$3,$4,0.0005,$5)",
    [manual, obra, atividade, m2, "1".repeat(64)],
  );
  await db.query(
    "INSERT INTO registro_apropriacao_saida(movimentacao_id,impressao) VALUES($1,$2)",
    [manual, "1".repeat(64)],
  );
  await recusar("INSERT INTO registro_apropriacao_saida(movimentacao_id,impressao) VALUES($1,$2)", [
    manual,
    "1".repeat(64),
  ]);
  // Falha após consumo desfaz o saldo e o livro sem apagar histórico confirmado.
  await db.query("SAVEPOINT lote_rollback");
  const descartado = randomUUID();
  await db.query(
    "UPDATE deposito_material SET saldo_fisico=0.9990 WHERE deposito_id=$1 AND material_id=$2",
    [a, m2],
  );
  await db.query(
    "INSERT INTO movimentacao_material(id,obra_codigo,tipo,material_id,deposito_origem_id,quantidade,atividade_id,responsavel_id) VALUES($1,$2,'Saida',$3,$4,0.0005,$5,$6)",
    [descartado, obra, m2, a, atividade, autor],
  );
  await db.query("ROLLBACK TO SAVEPOINT lote_rollback");
  await db.query("RELEASE SAVEPOINT lote_rollback");
  assert.equal(
    (await db.query("SELECT quantidade_restante::text AS q FROM lote_material WHERE id=$1", [lid]))
      .rows[0]!.q,
    "0.9995",
  );
  assert.equal(
    (
      await db.query("SELECT count(*)::int AS n FROM consumo_lote WHERE movimentacao_id=$1", [
        descartado,
      ])
    ).rows[0]!.n,
    0,
  );
  await db.query("SET CONSTRAINTS ALL IMMEDIATE");
  await db.query("SET CONSTRAINTS ALL DEFERRED");
  return {
    recusas,
    transferenciaPreservaCusto: true,
    centavosConservados: true,
    zeroConhecidoDiferenteDeDesconhecido: true,
    rollbackSaldoELotes: true,
  };
}
