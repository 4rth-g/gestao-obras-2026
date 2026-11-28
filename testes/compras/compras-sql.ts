import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
export interface BancoCompras {
  query(sql: string, args?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
}
/** Executar dentro de BEGIN/ROLLBACK, com migrations instaladas; não usa dados reais. */
export async function validarComprasSql(db: BancoCompras) {
  const obra = `CS-${randomUUID().slice(0, 12)}`,
    outra = `CS-${randomUUID().slice(0, 12)}`;
  const fornecedor = randomUUID(),
    deposito = randomUUID(),
    material = randomUUID(),
    pedido = randomUUID(),
    item = randomUUID(),
    autor = randomUUID();
  for (const codigo of [obra, outra])
    await db.query(
      "INSERT INTO obra(codigo,nome,tipo,cidade,uf,inicio_previsto,termino_previsto) VALUES($1,'SQL Compras','residencial','Aracaju','SE','2026-01-01','2027-12-31')",
      [codigo],
    );
  await db.query(
    "INSERT INTO fornecedor(id,nome,tipo_pessoa,documento) VALUES($1,'Fornecedor SQL','JURIDICA',$2)",
    [fornecedor, fornecedor.replaceAll("-", "").slice(0, 14)],
  );
  await db.query("INSERT INTO deposito(id,obra_codigo,nome) VALUES($1,$2,'Entrega SQL')", [
    deposito,
    obra,
  ]);
  await db.query(
    "INSERT INTO material(id,codigo_interno,descricao_padronizada,descricao_normalizada,unidade_estoque,categoria) VALUES($1,$2,$2,$2,'kg','Insumos')",
    [material, material.slice(0, 20)],
  );
  const inserir =
    "INSERT INTO pedido(id,codigo,obra_codigo,fornecedor_id,deposito_id,categoria,data_emissao,prazo_entrega,chave_comando,autor_id) VALUES($1,$2,$3,$4,$5,'Materiais','2026-11-26',$6,$7,$8)";
  await db.query(inserir, [
    pedido,
    `PC-${pedido.slice(0, 12)}`,
    obra,
    fornecedor,
    deposito,
    "2027-01-01",
    randomUUID(),
    autor,
  ]);
  const itemSql =
    "INSERT INTO item_pedido(id,pedido_id,material_id,quantidade,preco_unitario,unidade) VALUES($1,$2,$3,$4,$5,'kg')";
  await db.query(itemSql, [item, pedido, material, "2.125", "12.3456"]);
  assert.deepEqual(
    (
      await db.query("SELECT quantidade::text,preco_unitario::text FROM item_pedido WHERE id=$1", [
        item,
      ])
    ).rows,
    [{ quantidade: "2.1250", preco_unitario: "12.3456" }],
  );
  let recusas = 0;
  async function recusar(sql: string, args: unknown[] = [], codigo = "23514") {
    await db.query("SAVEPOINT compra_recusa");
    await assert.rejects(() => db.query(sql, args), { code: codigo });
    await db.query("ROLLBACK TO SAVEPOINT compra_recusa");
    await db.query("RELEASE SAVEPOINT compra_recusa");
    recusas += 1;
  }
  await recusar(
    inserir,
    [
      randomUUID(),
      `PC-${randomUUID().slice(0, 12)}`,
      outra,
      fornecedor,
      deposito,
      "2027-01-01",
      randomUUID(),
      autor,
    ],
    "23503",
  );
  await recusar(inserir, [
    randomUUID(),
    `PC-${randomUUID().slice(0, 12)}`,
    obra,
    fornecedor,
    deposito,
    "2026-11-25",
    randomUUID(),
    autor,
  ]);
  await recusar(itemSql, [randomUUID(), pedido, material, "-1", "1"]);
  await recusar(itemSql, [randomUUID(), pedido, material, "1", "-1"]);
  await recusar(itemSql, [randomUUID(), pedido, randomUUID(), "1", "1"], "23503");
  await recusar("UPDATE item_pedido SET descricao_servico='Ambíguo' WHERE id=$1", [item]);
  await recusar("UPDATE item_pedido SET quantidade_recebida=3 WHERE id=$1", [item]);
  await recusar("UPDATE pedido SET situacao='Inexistente' WHERE id=$1", [pedido]);
  const recebimento = randomUUID(),
    chave = randomUUID();
  const receber =
    "INSERT INTO recebimento(id,codigo,pedido_id,data,chave_comando) VALUES($1,$2,$3,'2026-11-26',$4)";
  await db.query(receber, [recebimento, `RC-${recebimento.slice(0, 12)}`, pedido, chave]);
  await recusar(receber, [randomUUID(), `RC-${randomUUID().slice(0, 12)}`, pedido, chave], "23505");
  await recusar(
    "INSERT INTO item_recebimento(id,recebimento_id,item_pedido_id,quantidade) VALUES($1,$2,$3,0)",
    [randomUUID(), recebimento, item],
  );
  await db.query(
    "INSERT INTO custo(id,codigo,obra_codigo,chave_origem,impressao,origem,pedido_id,categoria,situacao,data_fato,valor) VALUES($1,$2,$3,$4,$5,'Compras',$6,'Materiais','Comprometido','2026-11-26',26.23)",
    [randomUUID(), `CUS-${pedido}`, obra, `pedido:${pedido}:aprovacao`, "0".repeat(64), pedido],
  );
  await recusar("UPDATE custo SET valor=-1 WHERE pedido_id=$1", [pedido]);
  // Mesma sequência de gravação de origem/estoque/destino: falha deve reverter tudo.
  await db.query("SAVEPOINT recebimento_atomico");
  await db.query("UPDATE item_pedido SET quantidade_recebida=1 WHERE id=$1", [item]);
  await db.query(
    "INSERT INTO deposito_material(deposito_id,material_id,saldo_fisico,atualizado_em) VALUES($1,$2,1,now())",
    [deposito, material],
  );
  await db.query("UPDATE pedido SET situacao='Recebido parcialmente',versao=2 WHERE id=$1", [
    pedido,
  ]);
  await assert.rejects(() => db.query("UPDATE custo SET valor=-1 WHERE pedido_id=$1", [pedido]));
  await db.query("ROLLBACK TO SAVEPOINT recebimento_atomico");
  await db.query("RELEASE SAVEPOINT recebimento_atomico");
  assert.deepEqual(
    (await db.query("SELECT situacao,versao FROM pedido WHERE id=$1", [pedido])).rows,
    [{ situacao: "Pendente", versao: 1 }],
  );
  assert.deepEqual(
    (await db.query("SELECT quantidade_recebida::text AS q FROM item_pedido WHERE id=$1", [item]))
      .rows,
    [{ q: "0.0000" }],
  );
  assert.equal(
    (await db.query("SELECT * FROM deposito_material WHERE deposito_id=$1", [deposito])).rows
      .length,
    0,
  );
  return { recusas, rollbackAtomico: true, precisaoPreservada: true };
}
