import { randomUUID } from "node:crypto";
import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { prepararManutencao, bancoManutencao } from "./apoio-manutencao.ts";
test.setTimeout(60000);
async function preparar(page: Page) {
  const f = await prepararManutencao(page),
    fornecedor = randomUUID(),
    headers = { authorization: `Bearer ${f.token}` },
    base = `http://127.0.0.1:3000/api/obras/${f.obra}`;
  const db = bancoManutencao();
  await db.connect();
  try {
    await db.query(
      "INSERT INTO fornecedor(id,nome,tipo_pessoa,documento) VALUES($1,'Fornecedor estorno','JURIDICA',$2)",
      [fornecedor, fornecedor.replaceAll("-", "").slice(0, 14)],
    );
  } finally {
    await db.end();
  }
  const r = await page.request.post(`${base}/compras/pedidos`, {
    headers,
    data: {
      chaveComando: randomUUID(),
      fornecedorId: fornecedor,
      categoria: "Serviços",
      prazoEntrega: "2099-01-01",
      itens: [
        {
          descricaoServico: "Serviço de origem",
          unidade: "un",
          quantidade: "1",
          precoUnitario: "12.35",
        },
      ],
    },
  });
  expect(r.ok(), await r.text()).toBe(true);
  const p = (await r.json()).pedido;
  expect(
    (
      await page.request.post(`${base}/compras/pedidos/${p.id}/aprovacao`, {
        headers,
        data: { versao: 1 },
      })
    ).ok(),
  ).toBe(true);
  const livro = await page.request.get(`${base}/orcamento/custos`, { headers });
  expect(livro.ok()).toBe(true);
  return {
    ...f,
    headers,
    base,
    custo: (await livro.json()).custos[0] as { id: string; codigo: string },
  };
}
test("ORC-02: estorna parcialmente pela tela preservando original e recalculando totais", async ({
  page,
}) => {
  const f = await preparar(page);
  await page.getByRole("link", { name: "Livro-razão e estornos", exact: true }).click();
  await page
    .getByRole("combobox", { name: "Obra do livro-razão", exact: true })
    .selectOption(f.obra);
  await page
    .getByRole("combobox", { name: "Custo original", exact: true })
    .selectOption(f.custo.id);
  await page.getByLabel("Valor do estorno (R$)").fill("3,25");
  await page.getByLabel("Justificativa do estorno").fill("Correção parcial da origem");
  await page.getByRole("button", { name: "Confirmar estorno", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Estorno registrado");
  const db = bancoManutencao();
  await db.connect();
  try {
    expect(
      (await db.query("SELECT valor::text FROM custo WHERE id=$1", [f.custo.id])).rows[0].valor,
    ).toBe("12.35");
    expect(
      (
        await db.query(
          "SELECT valor::text,justificativa,autor_id FROM custo WHERE estornado_id=$1",
          [f.custo.id],
        )
      ).rows[0],
    ).toEqual({
      valor: "-3.25",
      justificativa: "Correção parcial da origem",
      autor_id: f.usuarioId,
    });
  } finally {
    await db.end();
  }
  const p = await page.request.get(`${f.base}/orcamento/panorama`, { headers: f.headers });
  expect((await p.json()).totais.comprometidoCentavos).toBe(910);
  expect((await new AxeBuilder({ page }).include("main").analyze()).violations).toEqual([]);
});
test("ORC-02: estornos concorrentes respeitam saldo restante e replay não duplica", async ({
  page,
}) => {
  const f = await preparar(page),
    a = { chaveComando: randomUUID(), valorCentavos: 800, justificativa: "Correção" },
    b = { ...a, chaveComando: randomUUID() };
  const r = await Promise.all(
    [a, b].map((data) =>
      page.request.post(`${f.base}/orcamento/custos/${f.custo.id}/estornos`, {
        headers: f.headers,
        data,
      }),
    ),
  );
  expect(r.map((x) => x.status()).sort()).toEqual([201, 409]);
  expect(
    (
      await page.request.post(`${f.base}/orcamento/custos/${f.custo.id}/estornos`, {
        headers: f.headers,
        data: r[0]!.ok() ? a : b,
      })
    ).ok(),
  ).toBe(true);
  const db = bancoManutencao();
  await db.connect();
  try {
    expect(
      (await db.query("SELECT * FROM custo WHERE estornado_id=$1", [f.custo.id])).rowCount,
    ).toBe(1);
  } finally {
    await db.end();
  }
});
