import assert from "node:assert/strict";
import { randomUUID, randomInt } from "node:crypto";
import type { BancoCompras } from "./compras-sql.ts";
export async function validarLote3Sql(db: BancoCompras) {
  const obra = `LT-${randomUUID().slice(0, 12)}`,
    deposito = randomUUID(),
    material = randomUUID(),
    etapa = randomUUID(),
    atividade = randomUUID(),
    autor = randomUUID();
  await db.query(
    "INSERT INTO obra(codigo,nome,tipo,cidade,uf,inicio_previsto,termino_previsto) VALUES($1,'Lote 3 SQL','residencial','Aracaju','SE','2026-01-01','2027-12-31')",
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
  await db.query("INSERT INTO deposito(id,obra_codigo,nome) VALUES($1,$2,'Lote 3 SQL')", [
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
  let recusas = 0;
  async function recusar(sql: string, args: unknown[] = [], codigo?: string) {
    await db.query("SAVEPOINT lote3_recusa");
    await assert.rejects(
      async () => {
        await db.query(sql, args);
        await db.query("SET CONSTRAINTS ALL IMMEDIATE");
      },
      codigo ? { code: codigo } : undefined,
    );
    await db.query("ROLLBACK TO SAVEPOINT lote3_recusa");
    await db.query("RELEASE SAVEPOINT lote3_recusa");
    recusas++;
  }
  const ajuste = randomUUID();
  const inserirAjuste =
    "INSERT INTO ajuste_inventario(id,obra_codigo,deposito_id,material_id,saldo_anterior,saldo_contado,justificativa,solicitante_id,chave_comando,impressao) VALUES($1,$2,$3,$4,10,$5,'Contagem física',$6,$7,$8)";
  await db.query(inserirAjuste, [
    ajuste,
    obra,
    deposito,
    material,
    "8.125",
    autor,
    randomUUID(),
    "0".repeat(64),
  ]);
  assert.equal(
    (
      await db.query(
        "SELECT saldo_fisico::text AS saldo FROM deposito_material WHERE deposito_id=$1 AND material_id=$2",
        [deposito, material],
      )
    ).rows[0]!.saldo,
    "10.0000",
  );
  await recusar(
    inserirAjuste,
    [randomUUID(), obra, deposito, material, "-1", autor, randomUUID(), "0".repeat(64)],
    "23514",
  );
  await recusar("UPDATE ajuste_inventario SET saldo_contado=7 WHERE id=$1", [ajuste]);
  await db.query(
    "UPDATE ajuste_inventario SET situacao='Aprovado',versao=2,decisor_id=$2,motivo_decisao='Conferido',decidido_em=now() WHERE id=$1",
    [ajuste, autor],
  );
  await db.query(
    "UPDATE deposito_material SET saldo_fisico=8.125 WHERE deposito_id=$1 AND material_id=$2",
    [deposito, material],
  );
  await recusar("UPDATE ajuste_inventario SET situacao='Reprovado' WHERE id=$1", [ajuste]);
  await recusar("DELETE FROM ajuste_inventario WHERE id=$1", [ajuste]);
  const saida = randomUUID(),
    reserva = randomUUID();
  await db.query(
    "INSERT INTO reserva_material(id,obra_codigo,deposito_id,material_id,atividade_id,quantidade_reservada,validade,responsavel_id) VALUES($1,$2,$3,$4,$5,2,'2099-01-01',$6)",
    [reserva, obra, deposito, material, atividade, autor],
  );
  await db.query(
    "UPDATE deposito_material SET saldo_fisico=7 WHERE deposito_id=$1 AND material_id=$2",
    [deposito, material],
  );
  await db.query(
    "UPDATE reserva_material SET quantidade_atendida=1.125,situacao='Parcialmente atendida',versao=2 WHERE id=$1",
    [reserva],
  );
  await db.query(
    "INSERT INTO movimentacao_material(id,obra_codigo,tipo,material_id,deposito_origem_id,quantidade,saldo_resultante,atividade_id,reserva_id,responsavel_id) VALUES($1,$2,'Saida',$3,$4,1.125,7,$5,$6,$7)",
    [saida, obra, material, deposito, atividade, reserva, autor],
  );
  await db.query(
    "INSERT INTO entrega_saida_material(movimentacao_id,obra_codigo,atividade_id,material_id,quantidade) VALUES($1,$2,$3,$4,1.125)",
    [saida, obra, atividade, material],
  );
  await db.query(
    "INSERT INTO comando_saida_material(chave,movimentacao_id,impressao) VALUES($1,$2,$3)",
    [randomUUID(), saida, "0".repeat(64)],
  );
  await db.query("SET CONSTRAINTS ALL IMMEDIATE");
  await db.query("SET CONSTRAINTS ALL DEFERRED");
  assert.equal(
    (
      await db.query("SELECT situacao FROM entrega_saida_material WHERE movimentacao_id=$1", [
        saida,
      ])
    ).rows[0]!.situacao,
    "Pendente de valoração",
  );
  await recusar(
    "INSERT INTO entrega_saida_material(movimentacao_id,obra_codigo,atividade_id,material_id,quantidade) VALUES($1,$2,$3,$4,1)",
    [saida, obra, atividade, material],
    "23505",
  );
  const residuo = randomUUID();
  const criarResiduo =
    "INSERT INTO residuo(id,codigo,obra_codigo,atividade_id,classe,quantidade,unidade,destinacao,transporte_externo,transportador_id,autor_id,chave_comando,impressao) VALUES($1,$2,$3,$4,'Classe II A',2.125,'kg','Reciclagem',$5,$6,$7,$8,$9)";
  await db.query(criarResiduo, [
    residuo,
    `RES-${residuo.slice(0, 12)}`,
    obra,
    atividade,
    false,
    null,
    autor,
    randomUUID(),
    "0".repeat(64),
  ]);
  await recusar("UPDATE residuo SET situacao='Destinado',versao=2 WHERE id=$1", [residuo]);
  await db.query("UPDATE residuo SET situacao='Em transporte',versao=2 WHERE id=$1", [residuo]);
  await db.query("UPDATE residuo SET situacao='Destinado',versao=3 WHERE id=$1", [residuo]);
  await recusar("UPDATE residuo SET situacao='Em transporte',versao=4 WHERE id=$1", [residuo]);
  await recusar("UPDATE residuo SET quantidade=3 WHERE id=$1", [residuo]);
  await recusar("DELETE FROM residuo WHERE id=$1", [residuo]);
  const fornecedor = randomUUID();
  await db.query(
    "INSERT INTO fornecedor(id,nome,tipo_pessoa,documento) VALUES($1,'Transportador','PJ',$2)",
    [fornecedor, fornecedor.replaceAll("-", "").slice(0, 14)],
  );
  await recusar(criarResiduo, [
    randomUUID(),
    "RES-sem-MTR",
    obra,
    atividade,
    true,
    fornecedor,
    autor,
    randomUUID(),
    "0".repeat(64),
  ]);
  const comMtr = randomUUID();
  await db.query(criarResiduo, [
    comMtr,
    "RES-com-MTR",
    obra,
    atividade,
    true,
    fornecedor,
    autor,
    randomUUID(),
    "0".repeat(64),
  ]);
  await db.query(
    "INSERT INTO evidencia(id,residuo_id,repositorio,chave,tipo,mime,tamanho,hash,autor_id,chave_comando) VALUES($1,$2,'teste',$3,'Documento','application/pdf',10,$4,$5,$6)",
    [randomUUID(), comMtr, randomUUID(), "0".repeat(64), autor, randomUUID()],
  );
  await db.query("SET CONSTRAINTS ALL IMMEDIATE");
  await db.query("SET CONSTRAINTS ALL DEFERRED");
  // Medição mantém a solicitação imutável e decisões finais não são reabertas.
  const medicao = randomUUID();
  await db.query(
    "INSERT INTO medicao(id,codigo,obra_codigo,atividade_id,valor,categoria,solicitante_id,chave_comando,impressao) VALUES($1,$2,$3,$4,100,'Serviços',$5,$6,$7)",
    [medicao, `MED-${medicao.slice(0, 12)}`, obra, atividade, autor, randomUUID(), "0".repeat(64)],
  );
  await db.query(
    "INSERT INTO evidencia(id,medicao_id,repositorio,chave,tipo,mime,tamanho,hash,autor_id,chave_comando) VALUES($1,$2,'teste',$3,'Documento','application/pdf',10,$4,$5,$6)",
    [randomUUID(), medicao, randomUUID(), "0".repeat(64), autor, randomUUID()],
  );
  await db.query("UPDATE medicao SET situacao='Complementação solicitada',versao=2 WHERE id=$1", [
    medicao,
  ]);
  await db.query("UPDATE medicao SET situacao='Aguardando decisão',versao=3 WHERE id=$1", [
    medicao,
  ]);
  await db.query("UPDATE medicao SET situacao='Aprovada',versao=4 WHERE id=$1", [medicao]);
  await recusar("UPDATE medicao SET situacao='Aguardando decisão',versao=5 WHERE id=$1", [medicao]);
  await recusar("UPDATE medicao SET valor=101,versao=5 WHERE id=$1", [medicao]);
  // FK real impede apontar item de locação fictício.
  await recusar(
    "INSERT INTO item_maquinario(id,codigo,descricao,categoria,tipo,origem,item_pedido_id) VALUES($1,$2,'Locado SQL','Maquinas','ferramenta','locado',$3)",
    [randomUUID(), randomUUID(), randomUUID()],
    "23503",
  );

  // Recebimento oficial em Orçamento persiste pendência sem fabricar Custo.
  await db.query(
    "INSERT INTO pendencia_valoracao_material(movimentacao_id,obra_codigo,atividade_id,material_id,quantidade,impressao) VALUES($1,$2,$3,$4,1.125,$5)",
    [saida, obra, atividade, material, "0".repeat(64)],
  );
  await recusar("DELETE FROM pendencia_valoracao_material WHERE movimentacao_id=$1", [saida]);
  const digitos = String(randomInt(100000000, 999999999)).split("").map(Number);
  for (const n of [9, 10])
    digitos.push(((digitos.reduce((s, v, i) => s + v * (n + 1 - i), 0) * 10) % 11) % 10);
  const funcao = randomUUID(),
    pessoa = randomUUID(),
    alocacao = randomUUID();
  await db.query("INSERT INTO funcao(id,nome) VALUES($1,$2)", [funcao, `Função ${funcao}`]);
  await db.query("INSERT INTO pessoa(id,funcao_id,diaria) VALUES($1,$2,100.50)", [pessoa, funcao]);
  await db.query(
    "INSERT INTO pessoa_identidade(pessoa_id,nome,cpf) VALUES($1,'Pessoa de ensaio',$2)",
    [pessoa, digitos.join("")],
  );
  await db.query(
    "INSERT INTO alocacao_pessoa(id,codigo,obra_codigo,atividade_id,pessoa_id,inicio,fim,diaria_snapshot,chave_comando,impressao,autor_id) VALUES($1,$2,$3,$4,$5,'2026-11-01','2026-11-03',100.50,$6,$7,$8)",
    [alocacao, `PES-ALO-${alocacao}`, obra, atividade, pessoa, randomUUID(), "0".repeat(64), autor],
  );
  await recusar("UPDATE alocacao_pessoa SET concluida_em=now() WHERE id=$1", [alocacao]);
  await recusar("UPDATE alocacao_pessoa SET diaria_snapshot=1 WHERE id=$1", [alocacao]);
  await db.query(
    "INSERT INTO custo(id,codigo,obra_codigo,chave_origem,impressao,origem,categoria,situacao,data_fato,valor,etapa_id,atividade_id) VALUES($1,$2,$3,$4,$5,'Pessoas','Mão de Obra','Realizado','2026-11-03',301.50,$6,$7)",
    [
      randomUUID(),
      `CPE-${alocacao}`,
      obra,
      `alocacao:Pessoas:${alocacao}:conclusao`,
      "0".repeat(64),
      etapa,
      atividade,
    ],
  );
  await db.query("UPDATE alocacao_pessoa SET concluida_em=now() WHERE id=$1", [alocacao]);
  await db.query("SET CONSTRAINTS ALL IMMEDIATE");
  await db.query("SET CONSTRAINTS ALL DEFERRED");
  await recusar("UPDATE alocacao_pessoa SET concluida_em=null WHERE id=$1", [alocacao]);
  return {
    recusas,
    ajusteNaoAntecipado: true,
    saidaComPendenciaDuravel: true,
    reservaParcialPreservada: true,
    residuoMtrObrigatorio: true,
    decisaoFinalImutavel: true,
    conclusaoPessoaExigeCusto: true,
  };
}
