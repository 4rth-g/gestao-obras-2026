import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { prepararManutencao, bancoManutencao } from "./apoio-manutencao.ts";
test.setTimeout(60000);
const api = "http://127.0.0.1:3000/api";
async function preparar(page: Page, manual = false) {
  const f = await prepararManutencao(page),
    deposito = randomUUID(),
    destino = randomUUID(),
    material = randomUUID(),
    fornecedor = randomUUID();
  const headers = { authorization: `Bearer ${f.token}` };
  const db = bancoManutencao();
  await db.connect();
  try {
    await db.query(
      "INSERT INTO deposito(id,obra_codigo,nome) VALUES($1,$3,'Lotes origem'),($2,$3,'Lotes destino')",
      [deposito, destino, f.obra],
    );
    await db.query(
      "INSERT INTO material(id,codigo_interno,descricao_padronizada,descricao_normalizada,unidade_estoque,categoria) VALUES($1,$2,$2,$2,'kg','Insumos')",
      [material, material.slice(0, 20)],
    );
    await db.query(
      "INSERT INTO fornecedor(id,nome,tipo_pessoa,documento) VALUES($1,'Fornecedor lotes','JURIDICA',$2)",
      [fornecedor, fornecedor.replaceAll("-", "").slice(0, 14)],
    );
  } finally {
    await db.end();
  }
  if (manual) {
    const r = await page.request.post(`${api}/materiais/entradas`, {
      headers,
      data: { obraCodigo: f.obra, depositoId: deposito, materialId: material, quantidade: 1 },
    });
    expect(r.ok(), await r.text()).toBe(true);
  }
  const pedidos = `${api}/obras/${f.obra}/compras/pedidos`;
  const emitido = await page.request.post(pedidos, {
    headers,
    data: {
      chaveComando: randomUUID(),
      fornecedorId: fornecedor,
      categoria: "Materiais",
      depositoId: deposito,
      prazoEntrega: "2099-01-01",
      itens: [{ materialId: material, unidade: "kg", quantidade: "3", precoUnitario: "0.005" }],
    },
  });
  expect(emitido.ok(), await emitido.text()).toBe(true);
  const pedido = (await emitido.json()).pedido;
  const aprovacao = await page.request.post(`${pedidos}/${pedido.id}/aprovacao`, {
    headers,
    data: { versao: 1 },
  });
  expect(aprovacao.ok(), await aprovacao.text()).toBe(true);
  const chave = randomUUID(),
    data = {
      chaveComando: chave,
      versao: 2,
      itens: [{ itemId: pedido.itens[0].id, quantidade: "3" }],
    };
  for (let i = 0; i < 2; i++) {
    const recebido = await page.request.post(`${pedidos}/${pedido.id}/recebimentos`, {
      headers,
      data,
    });
    expect(recebido.ok(), await recebido.text()).toBe(true);
  }
  return {
    ...f,
    deposito,
    destino,
    material,
    headers,
    pedidoId: pedido.id,
    base: `${api}/materiais/obras/${f.obra}/inventario`,
    panorama: `${api}/obras/${f.obra}/orcamento/panorama`,
  };
}
function saida(f: Awaited<ReturnType<typeof preparar>>, quantidade = "1", deposito = f.deposito) {
  return {
    chaveComando: randomUUID(),
    depositoId: deposito,
    materialId: f.material,
    atividadeId: f.atividade,
    quantidade,
  };
}
async function totais(page: Page, f: Awaited<ReturnType<typeof preparar>>, filtro = "") {
  const r = await page.request.get(f.panorama + filtro, { headers: f.headers });
  expect(r.ok(), await r.text()).toBe(true);
  return (await r.json()).totais;
}
test("MAT/COM/ORC: lote recebido conserva centavos na transferência, apropria pela tela e não duplica o realizado", async ({
  page,
}) => {
  const f = await preparar(page);
  const t = await page.request.post(`${api}/materiais/transferencias`, {
    headers: f.headers,
    data: {
      obraCodigo: f.obra,
      depositoOrigemId: f.deposito,
      depositoDestinoId: f.destino,
      materialId: f.material,
      quantidade: 1,
    },
  });
  expect(t.ok(), await t.text()).toBe(true);
  const transferencia = (await t.json()).id;
  const db = bancoManutencao();
  await db.connect();
  try {
    expect(
      (
        await db.query("SELECT count(*)::int AS n FROM lote_material WHERE deposito_id=$1", [
          f.destino,
        ])
      ).rows[0].n,
    ).toBe(0);
    const confirmado = await page.request.post(
      `${api}/materiais/obras/${f.obra}/transferencias/${transferencia}/confirmar`,
      { headers: f.headers },
    );
    expect(confirmado.ok(), await confirmado.text()).toBe(true);
    await page.getByRole("link", { name: "Estoque e inventário", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Estoque e inventário", exact: true }),
    ).toBeVisible();
    await page
      .getByRole("combobox", { name: "Obra do inventário", exact: true })
      .selectOption(f.obra);
    await page
      .getByRole("combobox", { name: "Tipo de operação", exact: true })
      .selectOption("saidas");
    await page
      .getByRole("combobox", { name: "Depósito do inventário", exact: true })
      .selectOption(f.destino);
    await page
      .getByRole("combobox", { name: "Material do inventário", exact: true })
      .selectOption(f.material);
    await page.getByLabel("Quantidade de saída", { exact: true }).fill("1");
    await page
      .getByRole("combobox", { name: "Atividade da saída", exact: true })
      .selectOption(f.atividade);
    await page
      .getByRole("button", { name: "Confirmar operação de inventário", exact: true })
      .click();
    await expect(page.getByRole("status")).toHaveText(
      "Saída registrada; custo atribuído à atividade.",
    );
    expect((await totais(page, f)).realizadoCentavos).toBe(2);
    expect((await totais(page, f, `?atividadeId=${f.atividade}`)).realizadoCentavos).toBe(1);
    const d = saida(f, "2");
    for (let i = 0; i < 2; i++) {
      const r = await page.request.post(f.base + "/saidas", { headers: f.headers, data: d });
      expect(r.ok(), await r.text()).toBe(true);
    }
    expect((await totais(page, f)).realizadoCentavos).toBe(2);
    expect((await totais(page, f, `?atividadeId=${f.atividade}`)).realizadoCentavos).toBe(2);
    const custos = (
      await db.query(
        "SELECT id,valor::text AS valor FROM custo WHERE pedido_id=$1 AND situacao='Realizado'",
        [f.pedidoId],
      )
    ).rows;
    expect(custos).toHaveLength(1);
    expect(custos[0].valor).toBe("0.02");
    expect(
      (
        await db.query(
          "SELECT sum(valor)::text AS valor FROM apropriacao_material WHERE obra_codigo=$1",
          [f.obra],
        )
      ).rows[0].valor,
    ).toBe("0.02");
    expect(
      (await db.query("SELECT * FROM pendencia_valoracao_material WHERE obra_codigo=$1", [f.obra]))
        .rowCount,
    ).toBe(0);
    const estorno = await page.request.post(
      `${api}/obras/${f.obra}/orcamento/custos/${custos[0].id}/estornos`,
      {
        headers: f.headers,
        data: {
          chaveComando: randomUUID(),
          valorCentavos: 1,
          justificativa: "Correção parcial do custo",
        },
      },
    );
    expect(estorno.ok(), await estorno.text()).toBe(true);
    expect((await totais(page, f)).realizadoCentavos).toBe(1);
    expect((await totais(page, f, `?atividadeId=${f.atividade}`)).realizadoCentavos).toBe(1);
    await page.reload();
    await page
      .getByRole("combobox", { name: "Obra do inventário", exact: true })
      .selectOption(f.obra);
    await expect(
      page.getByRole("heading", { name: "Histórico de movimentações", exact: true }),
    ).toBeVisible();
    expect((await new AxeBuilder({ page }).include("main").analyze()).violations).toEqual([]);
  } finally {
    await db.end();
  }
});
test("MAT/ORC: saída mista mantém pendência só da parcela sem aquisição conhecida", async ({
  page,
}) => {
  const f = await preparar(page, true),
    r = await page.request.post(f.base + "/saidas", { headers: f.headers, data: saida(f, "2") });
  expect(r.ok(), await r.text()).toBe(true);
  expect((await r.json()).situacaoFinanceira).toBe("Parcialmente apropriada");
  const db = bancoManutencao();
  await db.connect();
  try {
    expect(
      (
        await db.query(
          "SELECT quantidade::text AS q FROM pendencia_valoracao_material WHERE obra_codigo=$1",
          [f.obra],
        )
      ).rows,
    ).toEqual([{ q: "1.0000" }]);
    expect(
      (
        await db.query(
          "SELECT sum(valor)::text AS v FROM apropriacao_material WHERE obra_codigo=$1",
          [f.obra],
        )
      ).rows[0].v,
    ).toBe("0.01");
    expect((await totais(page, f)).realizadoCentavos).toBe(2);
  } finally {
    await db.end();
  }
});
test("MAT/ORC: saídas concorrentes e replay conservam saldo, lote e apropriação", async ({
  page,
}) => {
  const f = await preparar(page),
    dados = [saida(f, "2"), saida(f, "2")];
  const rs = await Promise.all(
    dados.map((data) => page.request.post(f.base + "/saidas", { headers: f.headers, data })),
  );
  expect(rs.map((r) => r.status()).sort()).toEqual([201, 409]);
  const vencedor = rs[0]!.ok() ? dados[0] : dados[1];
  const replay = await page.request.post(f.base + "/saidas", {
    headers: f.headers,
    data: vencedor,
  });
  expect(replay.ok(), await replay.text()).toBe(true);
  const db = bancoManutencao();
  await db.connect();
  try {
    expect(
      (
        await db.query(
          "SELECT quantidade_restante::text AS q FROM lote_material WHERE deposito_id=$1 AND material_id=$2",
          [f.deposito, f.material],
        )
      ).rows,
    ).toEqual([{ q: "1.0000" }]);
    expect(
      (
        await db.query("SELECT count(*)::int AS n FROM apropriacao_material WHERE obra_codigo=$1", [
          f.obra,
        ])
      ).rows[0].n,
    ).toBe(1);
    expect((await totais(page, f)).realizadoCentavos).toBe(2);
  } finally {
    await db.end();
  }
});
test("MAT/ORC: falha na apropriação reverte movimento e lote e permite tentar novamente", async ({
  page,
}) => {
  const f = await preparar(page),
    db = bancoManutencao(),
    nome = `teste_apropriacao_${randomUUID().replaceAll("-", "")}`;
  await db.connect();
  try {
    await db.query(
      `CREATE FUNCTION ${nome}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.obra_codigo='${f.obra}' THEN RAISE EXCEPTION 'Falha de apropriação E2E'; END IF; RETURN NEW; END $$`,
    );
    await db.query(
      `CREATE TRIGGER ${nome} BEFORE INSERT ON apropriacao_material FOR EACH ROW EXECUTE FUNCTION ${nome}()`,
    );
    const data = saida(f),
      falha = await page.request.post(f.base + "/saidas", { headers: f.headers, data });
    expect(falha.status()).toBe(500);
    expect(
      (
        await db.query(
          "SELECT quantidade_restante::text AS q FROM lote_material WHERE deposito_id=$1 AND material_id=$2",
          [f.deposito, f.material],
        )
      ).rows,
    ).toEqual([{ q: "3.0000" }]);
    expect(
      (
        await db.query(
          "SELECT * FROM movimentacao_material WHERE obra_codigo=$1 AND tipo='Saida'",
          [f.obra],
        )
      ).rowCount,
    ).toBe(0);
    await db.query(`DROP TRIGGER ${nome} ON apropriacao_material`);
    const ok = await page.request.post(f.base + "/saidas", { headers: f.headers, data });
    expect(ok.ok(), await ok.text()).toBe(true);
    expect((await totais(page, f)).realizadoCentavos).toBe(2);
  } finally {
    await db.query(`DROP TRIGGER IF EXISTS ${nome} ON apropriacao_material`);
    await db.query(`DROP FUNCTION IF EXISTS ${nome}()`);
    await db.end();
  }
});
