import { dataDeHoje } from "../../src/compartilhado/data.ts";
import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { prepararManutencao, bancoManutencao } from "./apoio-manutencao.ts";
// Cenários completos com múltiplas sessões e operações de tela.
test.setTimeout(60000);
test("FER-01: cadastro próprio/locado, alteração, qualificações e situação filtrada pela tela", async ({
  page,
}) => {
  const f = await prepararManutencao(page),
    headers = { authorization: `Bearer ${f.token}` },
    categoria = `Lista-${randomUUID().slice(0, 8)}`;
  const db = bancoManutencao();
  await db.connect();
  const fornecedor = randomUUID(),
    funcao = randomUUID(),
    pessoa = randomUUID(),
    qualificacao = `Operar-${randomUUID().slice(0, 8)}`;
  try {
    await db.query(
      "INSERT INTO fornecedor(id,nome,tipo_pessoa,documento) VALUES ($1,'Locadora de teste','JURIDICA',$2)",
      [fornecedor, fornecedor.replaceAll("-", "").slice(0, 14)],
    );
    await db.query("INSERT INTO funcao(id,nome) VALUES ($1,$2)", [funcao, qualificacao]);
    await db.query("INSERT INTO pessoa(id,funcao_id,diaria) VALUES ($1,$2,10)", [pessoa, funcao]);
    await db.query("INSERT INTO qualificacao(id,pessoa_id,tipo) VALUES ($1,$2,$3)", [
      randomUUID(),
      pessoa,
      qualificacao,
    ]);
  } finally {
    await db.end();
  }
  const base = `/api/obras/${f.obra}/compras/pedidos`;
  const r = await page.request.post(base, {
    headers,
    data: {
      chaveComando: randomUUID(),
      fornecedorId: fornecedor,
      categoria: "Equipamentos",
      prazoEntrega: "2099-01-01",
      itens: [
        {
          descricaoServico: "Locação para listagem",
          quantidade: "1",
          unidade: "un",
          precoUnitario: "100",
        },
      ],
    },
  });
  expect(r.ok(), await r.text()).toBe(true);
  const pedido = (await r.json()).pedido;
  expect(
    (
      await page.request.post(`${base}/${pedido.id}/aprovacao`, {
        headers,
        data: { versao: pedido.versao },
      })
    ).ok(),
  ).toBe(true);
  await page.getByRole("link", { name: "Ferramentas e Maquinário", exact: true }).click();
  const cadastro = page.locator("form").first();
  for (const origem of ["proprio", "locado"]) {
    await cadastro.getByLabel("Descrição", { exact: true }).fill(`Item ${origem} ${categoria}`);
    await cadastro.getByLabel("Categoria", { exact: true }).fill(categoria);
    await cadastro.getByRole("combobox", { name: "Tipo", exact: true }).selectOption("equipamento");
    await cadastro.getByRole("combobox", { name: "Origem", exact: true }).selectOption(origem);
    await cadastro.getByLabel("Identificação", { exact: true }).fill(randomUUID());
    if (origem === "proprio") await cadastro.getByLabel("Diária (R$)").fill("12.35");
    else await cadastro.getByLabel("UUID do item de pedido (COM)").fill(pedido.itens[0].id);
    await cadastro.getByRole("button", { name: "Cadastrar", exact: true }).click();
    await expect(page.getByRole("status")).toContainText("Item cadastrado:");
    await expect(cadastro.getByLabel("Descrição", { exact: true })).toHaveValue("");
  }
  await page.getByLabel("Categoria", { exact: true }).first().fill(categoria);
  const itens = page.getByRole("listitem").filter({ hasText: categoria });
  await expect(itens).toHaveCount(2);
  const proprio = itens.filter({ hasText: `Item proprio ${categoria}` });
  await expect(proprio).toContainText("Situação: Disponível");
  await proprio.getByRole("button", { name: "Alterar", exact: true }).click();
  const editor = page.getByRole("heading", { name: /^Alterar FER-/ }).locator("..");
  await editor.getByLabel("Descrição", { exact: true }).fill(`Item alterado ${categoria}`);
  await editor.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(page.getByRole("status")).toHaveText("Item atualizado.");
  const alterado = itens.filter({ hasText: `Item alterado ${categoria}` });
  await alterado.getByRole("button", { name: "Qualificações", exact: true }).click();
  await page.getByLabel("Qualificação do PES").fill(qualificacao);
  await page.getByRole("button", { name: "Incluir qualificação" }).click();
  await expect(page.getByRole("status")).toHaveText("Qualificação incluída.");
  await page.reload();
  await page.getByLabel("Categoria", { exact: true }).first().fill(categoria);
  await expect(alterado).toBeVisible();
  await alterado.getByRole("button", { name: "Qualificações", exact: true }).click();
  await expect(page.getByRole("listitem").filter({ hasText: qualificacao })).toHaveCount(1);
  await page.getByRole("button", { name: "Remover", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Qualificação removida.");
  await page.getByRole("button", { name: "Fechar", exact: true }).click();
  const lista = await (
    await page.request.get(`/api/ferramentas/itens?categoria=${categoria}`, { headers })
  ).json();
  const id = lista.find((i: { origem: string }) => i.origem === "proprio").id;
  const hoje = dataDeHoje();
  const bloqueio = await page.request.post(`/api/ferramentas/obras/${f.obra}/agenda/bloqueios`, {
    headers,
    data: {
      chaveComando: randomUUID(),
      itemId: id,
      inicio: hoje,
      fim: hoje,
      natureza: "Manutenção",
      motivo: "Revisão de teste",
    },
  });
  // A rota pública de bloqueio pode ser exercitada independentemente de reservas.
  expect(bloqueio.ok(), await bloqueio.text()).toBe(true);
  await page.getByLabel("Situação do item").selectOption("Em manutenção");
  await expect(itens).toHaveCount(1);
  await expect(alterado).toContainText("Situação: Em manutenção");
  const filtrado = await page.request.get(
    `/api/ferramentas/itens?categoria=${categoria}&situacao=${encodeURIComponent("Em manutenção")}`,
    { headers },
  );
  expect((await filtrado.json()).map((i: { id: string }) => i.id)).toEqual([id]);
  expect((await new AxeBuilder({ page }).include("main").analyze()).violations).toEqual([]);
});
