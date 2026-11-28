import { randomUUID } from "node:crypto";
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { prepararManutencao, bancoManutencao } from "./apoio-manutencao.ts";
test.setTimeout(60000);
test("MAT-07: cadastro, duplicidade normalizada, alteração e histórico pela tela", async ({
  page,
}) => {
  const f = await prepararManutencao(page),
    headers = { authorization: `Bearer ${f.token}` },
    base = "http://127.0.0.1:3000/api/materiais/catalogo";
  for (const [tipo, valor] of [
    ["unidades", "kg"],
    ["categorias", "Insumos"],
  ])
    expect((await page.request.post(`${base}/${tipo}`, { headers, data: { valor } })).ok()).toBe(
      true,
    );
  await page.getByRole("link", { name: "Catálogo de materiais", exact: true }).click();
  const descricao = `Cimento E2E ${randomUUID().slice(0, 8)}`;
  await page.getByLabel("Descrição do material", { exact: true }).fill(descricao);
  await page.getByRole("combobox", { name: "Unidade de estoque", exact: true }).selectOption("kg");
  await page
    .getByRole("combobox", { name: "Categoria do material", exact: true })
    .selectOption("Insumos");
  await page.getByRole("button", { name: "Cadastrar material", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Catálogo atualizado.");
  const row = page.getByRole("row").filter({ hasText: descricao });
  await expect(row).toBeVisible();
  const codigo = await row.getByRole("rowheader").innerText();
  const duplicado = await page.request.post(base, {
    headers,
    data: {
      descricaoPadronizada: `  ${descricao.toUpperCase()}  `,
      unidadeEstoque: "kg",
      categoria: "Insumos",
    },
  });
  expect(duplicado.status()).toBe(409);
  await row.getByRole("button", { name: `Alterar ${codigo}`, exact: true }).click();
  await page
    .getByRole("combobox", { name: "Situação do material", exact: true })
    .selectOption("Inativa");
  await page.getByRole("button", { name: "Salvar alteração do material", exact: true }).click();
  await expect(row).toContainText("Inativa");
  const db = bancoManutencao();
  await db.connect();
  try {
    const material = (await db.query("SELECT * FROM material WHERE codigo_interno=$1", [codigo]))
      .rows[0];
    expect(material.versao).toBe(2);
    expect(
      (
        await db.query("SELECT * FROM historico_catalogo_material WHERE material_id=$1", [
          material.id,
        ])
      ).rowCount,
    ).toBe(2);
  } finally {
    await db.end();
  }
  expect((await new AxeBuilder({ page }).include("main").analyze()).violations).toEqual([]);
});
test("MAT-07: unidade de material referenciado em pedido não pode ser reinterpretada", async ({
  page,
}) => {
  const f = await prepararManutencao(page),
    headers = { authorization: `Bearer ${f.token}` },
    base = "http://127.0.0.1:3000/api/materiais/catalogo";
  for (const [tipo, valor] of [
    ["unidades", "kg"],
    ["unidades", "un"],
    ["categorias", "Insumos"],
  ])
    expect((await page.request.post(`${base}/${tipo}`, { headers, data: { valor } })).ok()).toBe(
      true,
    );
  const d = {
    descricaoPadronizada: `Material ${randomUUID()}`,
    unidadeEstoque: "kg",
    categoria: "Insumos",
  };
  const r = await page.request.post(base, { headers, data: d });
  expect(r.ok(), await r.text()).toBe(true);
  const material = (await r.json()).material;
  const fornecedor = randomUUID(),
    deposito = randomUUID(),
    db = bancoManutencao();
  await db.connect();
  try {
    await db.query(
      "INSERT INTO fornecedor(id,nome,tipo_pessoa,documento) VALUES($1,'Fornecedor catálogo','JURIDICA',$2)",
      [fornecedor, fornecedor.replaceAll("-", "").slice(0, 14)],
    );
    await db.query("INSERT INTO deposito(id,obra_codigo,nome) VALUES($1,$2,'Depósito catálogo')", [
      deposito,
      f.obra,
    ]);
  } finally {
    await db.end();
  }
  const pedido = await page.request.post(
    `http://127.0.0.1:3000/api/obras/${f.obra}/compras/pedidos`,
    {
      headers,
      data: {
        chaveComando: randomUUID(),
        fornecedorId: fornecedor,
        depositoId: deposito,
        categoria: "Materiais",
        prazoEntrega: "2099-01-01",
        itens: [{ materialId: material.id, unidade: "kg", quantidade: "1", precoUnitario: "1" }],
      },
    },
  );
  expect(pedido.ok(), await pedido.text()).toBe(true);
  const alteracao = await page.request.put(`${base}/${material.id}`, {
    headers,
    data: { ...d, unidadeEstoque: "un", situacao: "Ativa", versao: 1 },
  });
  expect(alteracao.status()).toBe(409);
  expect((await alteracao.json()).tipo).toBe("UnidadeEmUso");
});
