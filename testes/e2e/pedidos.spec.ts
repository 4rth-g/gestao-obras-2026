import { randomUUID } from "node:crypto";
import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { prepararManutencao, bancoManutencao } from "./apoio-manutencao.ts";
test.setTimeout(60000);
async function preparar(page: Page) {
  const f = await prepararManutencao(page),
    fornecedor = randomUUID(),
    deposito = randomUUID(),
    material = randomUUID();
  const db = bancoManutencao();
  await db.connect();
  try {
    await db.query(
      "INSERT INTO fornecedor(id,nome,tipo_pessoa,documento) VALUES($1,$2,'JURIDICA',$3)",
      [fornecedor, `Fornecedor ${fornecedor}`, fornecedor.replaceAll("-", "").slice(0, 14)],
    );
    await db.query("INSERT INTO deposito(id,obra_codigo,nome) VALUES($1,$2,'Entrega de compras')", [
      deposito,
      f.obra,
    ]);
    await db.query(
      "INSERT INTO material(id,codigo_interno,descricao_padronizada,descricao_normalizada,unidade_estoque,categoria) VALUES($1,$2,$3,$3,'kg','Insumos')",
      [material, material.slice(0, 20), `Material ${material}`],
    );
  } finally {
    await db.end();
  }
  return {
    ...f,
    fornecedor,
    deposito,
    material,
    base: `http://127.0.0.1:3000/api/obras/${f.obra}/compras/pedidos`,
    headers: { authorization: `Bearer ${f.token}` },
  };
}
function dados(f: { fornecedor: string; deposito: string; material: string }) {
  return {
    chaveComando: randomUUID(),
    fornecedorId: f.fornecedor,
    categoria: "Materiais",
    depositoId: f.deposito,
    prazoEntrega: "2099-01-01",
    itens: [
      { materialId: f.material, unidade: "kg", quantidade: "2.125", precoUnitario: "12.3456" },
    ],
  };
}
test("COM-01: emite serviço pela tela, aprova, persiste compromisso e mantém acessibilidade", async ({
  page,
}) => {
  const f = await preparar(page);
  await page.getByRole("link", { name: "Pedidos", exact: true }).click();
  await page.getByRole("combobox", { name: "Obra do pedido", exact: true }).selectOption(f.obra);
  await page
    .getByRole("combobox", { name: "Fornecedor do pedido", exact: true })
    .selectOption(f.fornecedor);
  await page
    .getByRole("combobox", { name: "Categoria do pedido", exact: true })
    .selectOption("Serviços");
  await page.getByLabel("Prazo de entrega").fill("2099-01-01");
  await page.getByLabel("Descrição do serviço").fill("Serviço contratado");
  await page.getByLabel("Quantidade do item").fill("2.125");
  await page.getByLabel("Preço unitário (R$)").fill("12.3456");
  await page.getByRole("button", { name: "Emitir pedido pendente" }).click();
  await expect(page.getByRole("status")).toContainText("Pendente");
  const botao = page.getByRole("button", { name: /^Aprovar PC-/ });
  const codigo = (await botao.innerText()).replace("Aprovar ", "");
  await botao.click();
  await expect(page.getByRole("status")).toContainText("Aprovado");
  const db = bancoManutencao();
  await db.connect();
  try {
    const p = (await db.query("SELECT * FROM pedido WHERE codigo=$1", [codigo])).rows[0];
    expect(p.situacao).toBe("Aprovado");
    expect(p.versao).toBe(2);
    expect(
      (await db.query("SELECT valor::text,situacao FROM custo WHERE pedido_id=$1", [p.id])).rows,
    ).toEqual([{ valor: "26.23", situacao: "Comprometido" }]);
    expect(
      (await db.query("SELECT * FROM movimentacao_material WHERE obra_codigo=$1", [f.obra]))
        .rowCount,
    ).toBe(0);
  } finally {
    await db.end();
  }
  expect((await new AxeBuilder({ page }).include("main").analyze()).violations).toEqual([]);
});
test("COM-01: emissão e aprovação concorrentes não duplicam pedido nem custo", async ({ page }) => {
  const f = await preparar(page),
    d = dados(f);
  const emitidos = await Promise.all(
    [1, 2].map(() => page.request.post(f.base, { headers: f.headers, data: d })),
  );
  for (const r of emitidos) expect(r.ok(), await r.text()).toBe(true);
  const p = (await emitidos[0]!.json()).pedido;
  expect((await emitidos[1]!.json()).pedido.id).toBe(p.id);
  const aprovados = await Promise.all(
    [1, 2].map(() =>
      page.request.post(`${f.base}/${p.id}/aprovacao`, { headers: f.headers, data: { versao: 1 } }),
    ),
  );
  for (const r of aprovados) expect(r.ok(), await r.text()).toBe(true);
  const db = bancoManutencao();
  await db.connect();
  try {
    expect(
      (await db.query("SELECT * FROM pedido WHERE chave_comando=$1", [d.chaveComando])).rowCount,
    ).toBe(1);
    expect((await db.query("SELECT * FROM custo WHERE pedido_id=$1", [p.id])).rowCount).toBe(1);
    expect(
      (
        await db.query(
          "SELECT preco_unitario::text,quantidade::text,unidade FROM item_pedido WHERE pedido_id=$1",
          [p.id],
        )
      ).rows[0],
    ).toEqual({ preco_unitario: "12.3456", quantidade: "2.1250", unidade: "kg" });
  } finally {
    await db.end();
  }
});
test("COM-01: falha SQL do destino reverte aprovação e permite tentar novamente", async ({
  page,
}) => {
  const f = await preparar(page);
  const r = await page.request.post(f.base, { headers: f.headers, data: dados(f) });
  expect(r.ok(), await r.text()).toBe(true);
  const p = (await r.json()).pedido;
  const db = bancoManutencao();
  await db.connect();
  const sufixo = randomUUID().replaceAll("-", "");
  try {
    // A falha atinge somente o pedido criado por este teste e é removida no finally.
    await db.query(
      `CREATE FUNCTION falhar_custo_${sufixo}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.pedido_id='${p.id}'::uuid THEN RAISE EXCEPTION 'Falha de destino simulada'; END IF; RETURN NEW; END $$`,
    );
    await db.query(
      `CREATE TRIGGER falhar_custo_${sufixo} BEFORE INSERT ON custo FOR EACH ROW EXECUTE FUNCTION falhar_custo_${sufixo}()`,
    );
    const falha = await page.request.post(`${f.base}/${p.id}/aprovacao`, {
      headers: f.headers,
      data: { versao: 1 },
    });
    expect(falha.status()).toBe(500);
    expect(
      (await db.query("SELECT situacao,versao FROM pedido WHERE id=$1", [p.id])).rows[0],
    ).toEqual({ situacao: "Pendente", versao: 1 });
    expect((await db.query("SELECT * FROM custo WHERE pedido_id=$1", [p.id])).rowCount).toBe(0);
  } finally {
    await db.query(`DROP TRIGGER IF EXISTS falhar_custo_${sufixo} ON custo`);
    await db.query(`DROP FUNCTION IF EXISTS falhar_custo_${sufixo}()`);
    await db.end();
  }
  expect(
    (
      await page.request.post(`${f.base}/${p.id}/aprovacao`, {
        headers: f.headers,
        data: { versao: 1 },
      })
    ).ok(),
  ).toBe(true);
});
test("COM-01: recusa fornecedor inativo, depósito de outra obra e alteração da chave", async ({
  page,
}) => {
  const f = await preparar(page),
    d = dados(f);
  const r = await page.request.post(f.base, { headers: f.headers, data: d });
  expect(r.ok()).toBe(true);
  expect(
    (
      await page.request.post(f.base, {
        headers: f.headers,
        data: { ...d, prazoEntrega: "2099-02-01" },
      })
    ).status(),
  ).toBe(409);
  const db = bancoManutencao();
  await db.connect();
  try {
    await db.query("UPDATE fornecedor SET ativo=false WHERE id=$1", [f.fornecedor]);
  } finally {
    await db.end();
  }
  expect(
    (
      await page.request.post(f.base, {
        headers: f.headers,
        data: { ...d, chaveComando: randomUUID() },
      })
    ).status(),
  ).toBe(400);
  const pedido = (await r.json()).pedido;
  expect(
    (
      await page.request.post(`${f.base}/${pedido.id}/aprovacao`, {
        headers: f.headers,
        data: { versao: 1 },
      })
    ).status(),
  ).toBe(400);
});

test("COM-02: recebe pela tela em duas parcelas, mantém estoque e financeiro consistentes", async ({
  page,
}) => {
  const f = await preparar(page),
    d = dados(f);
  const emissao = await page.request.post(f.base, { headers: f.headers, data: d });
  expect(emissao.ok(), await emissao.text()).toBe(true);
  const p = (await emissao.json()).pedido;
  const aprovacao = await page.request.post(`${f.base}/${p.id}/aprovacao`, {
    headers: f.headers,
    data: { versao: 1 },
  });
  expect(aprovacao.ok(), await aprovacao.text()).toBe(true);
  await page.getByRole("link", { name: "Pedidos", exact: true }).click();
  await page.getByRole("combobox", { name: "Obra do pedido", exact: true }).selectOption(f.obra);
  await page.getByLabel(`Quantidade recebida do item 1 de ${p.codigo}`, { exact: true }).fill("1");
  await page
    .getByRole("button", { name: `Registrar recebimento de ${p.codigo}`, exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("Recebido parcialmente");
  const db = bancoManutencao();
  await db.connect();
  try {
    expect(
      (
        await db.query(
          "SELECT saldo_fisico::text FROM deposito_material WHERE deposito_id=$1 AND material_id=$2",
          [f.deposito, f.material],
        )
      ).rows[0].saldo_fisico,
    ).toBe("1.0000");
    expect(
      (
        await db.query(
          "SELECT situacao,valor::text FROM custo WHERE pedido_id=$1 ORDER BY situacao",
          [p.id],
        )
      ).rows,
    ).toEqual([
      { situacao: "Comprometido", valor: "13.88" },
      { situacao: "Realizado", valor: "12.35" },
    ]);
  } finally {
    await db.end();
  }
  await page
    .getByLabel(`Quantidade recebida do item 1 de ${p.codigo}`, { exact: true })
    .fill("1.125");
  await page
    .getByRole("button", { name: `Registrar recebimento de ${p.codigo}`, exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("Recebido");
  const fim = bancoManutencao();
  await fim.connect();
  try {
    expect(
      (await fim.query("SELECT situacao,versao FROM pedido WHERE id=$1", [p.id])).rows[0],
    ).toEqual({ situacao: "Recebido", versao: 4 });
    expect(
      (
        await fim.query(
          "SELECT saldo_fisico::text FROM deposito_material WHERE deposito_id=$1 AND material_id=$2",
          [f.deposito, f.material],
        )
      ).rows[0].saldo_fisico,
    ).toBe("2.1250");
    expect(
      (
        await fim.query(
          "SELECT sum(valor)::text AS total FROM custo WHERE pedido_id=$1 AND situacao='Realizado'",
          [p.id],
        )
      ).rows[0].total,
    ).toBe("26.23");
  } finally {
    await fim.end();
  }
});
test("COM-02: recebimento concorrente é idempotente e excesso é recusado", async ({ page }) => {
  const f = await preparar(page),
    emissao = await page.request.post(f.base, { headers: f.headers, data: dados(f) });
  expect(emissao.ok()).toBe(true);
  const p = (await emissao.json()).pedido;
  expect(
    (
      await page.request.post(`${f.base}/${p.id}/aprovacao`, {
        headers: f.headers,
        data: { versao: 1 },
      })
    ).ok(),
  ).toBe(true);
  const d = {
    chaveComando: randomUUID(),
    versao: 2,
    itens: [{ itemId: p.itens[0].id, quantidade: "1" }],
  };
  const r = await Promise.all(
    [1, 2].map(() =>
      page.request.post(`${f.base}/${p.id}/recebimentos`, { headers: f.headers, data: d }),
    ),
  );
  for (const resp of r) expect(resp.ok(), await resp.text()).toBe(true);
  expect((await r[0]!.json()).recebimento.id).toBe((await r[1]!.json()).recebimento.id);
  expect(
    (
      await page.request.post(`${f.base}/${p.id}/recebimentos`, {
        headers: f.headers,
        data: {
          ...d,
          chaveComando: randomUUID(),
          versao: 3,
          itens: [{ itemId: p.itens[0].id, quantidade: "2" }],
        },
      })
    ).status(),
  ).toBe(400);
  const db = bancoManutencao();
  await db.connect();
  try {
    expect((await db.query("SELECT * FROM recebimento WHERE pedido_id=$1", [p.id])).rowCount).toBe(
      1,
    );
    expect(
      (await db.query("SELECT * FROM movimentacao_material WHERE obra_codigo=$1", [f.obra]))
        .rowCount,
    ).toBe(1);
  } finally {
    await db.end();
  }
});
test("COM-02: falha financeira desfaz também entrada de estoque e recebimento", async ({
  page,
}) => {
  const f = await preparar(page),
    emissao = await page.request.post(f.base, { headers: f.headers, data: dados(f) });
  expect(emissao.ok()).toBe(true);
  const p = (await emissao.json()).pedido;
  expect(
    (
      await page.request.post(`${f.base}/${p.id}/aprovacao`, {
        headers: f.headers,
        data: { versao: 1 },
      })
    ).ok(),
  ).toBe(true);
  const db = bancoManutencao();
  await db.connect();
  const sufixo = randomUUID().replaceAll("-", "");
  try {
    await db.query(
      `CREATE FUNCTION falhar_recebimento_${sufixo}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.pedido_id='${p.id}'::uuid AND NEW.situacao='Realizado' THEN RAISE EXCEPTION 'Falha financeira simulada'; END IF; RETURN NEW; END $$`,
    );
    await db.query(
      `CREATE TRIGGER falhar_recebimento_${sufixo} BEFORE INSERT ON custo FOR EACH ROW EXECUTE FUNCTION falhar_recebimento_${sufixo}()`,
    );
    const r = await page.request.post(`${f.base}/${p.id}/recebimentos`, {
      headers: f.headers,
      data: {
        chaveComando: randomUUID(),
        versao: 2,
        itens: [{ itemId: p.itens[0].id, quantidade: "1" }],
      },
    });
    expect(r.status()).toBe(500);
    expect((await db.query("SELECT * FROM recebimento WHERE pedido_id=$1", [p.id])).rowCount).toBe(
      0,
    );
    expect(
      (await db.query("SELECT * FROM movimentacao_material WHERE obra_codigo=$1", [f.obra]))
        .rowCount,
    ).toBe(0);
    expect(
      (await db.query("SELECT * FROM deposito_material WHERE deposito_id=$1", [f.deposito]))
        .rowCount,
    ).toBe(0);
    expect(
      (await db.query("SELECT situacao,versao FROM pedido WHERE id=$1", [p.id])).rows[0],
    ).toEqual({ situacao: "Aprovado", versao: 2 });
    expect(
      (await db.query("SELECT valor::text FROM custo WHERE pedido_id=$1", [p.id])).rows[0].valor,
    ).toBe("26.23");
  } finally {
    await db.query(`DROP TRIGGER IF EXISTS falhar_recebimento_${sufixo} ON custo`);
    await db.query(`DROP FUNCTION IF EXISTS falhar_recebimento_${sufixo}()`);
    await db.end();
  }
});
