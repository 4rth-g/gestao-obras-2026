import { randomUUID } from "node:crypto";
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { prepararManutencao, bancoManutencao } from "./apoio-manutencao.ts";
test.setTimeout(60000);
test("ORC-03: orçamento e pedido reais alimentam panorama, filtros e alerta de desvio", async ({
  page,
}) => {
  const f = await prepararManutencao(page),
    fornecedor = randomUUID();
  const headers = { authorization: `Bearer ${f.token}` },
    api = `http://127.0.0.1:3000/api/obras/${f.obra}`;
  const db = bancoManutencao();
  await db.connect();
  try {
    await db.query(
      "INSERT INTO fornecedor(id,nome,tipo_pessoa,documento) VALUES($1,'Fornecedor financeiro','JURIDICA',$2)",
      [fornecedor, fornecedor.replaceAll("-", "").slice(0, 14)],
    );
  } finally {
    await db.end();
  }
  const orcamento = await page.request.post(`${api}/orcamento`, {
    headers,
    data: { previsoes: [{ categoria: "Serviços", valorCentavos: 1000 }] },
  });
  expect(orcamento.ok(), await orcamento.text()).toBe(true);
  const emissao = await page.request.post(`${api}/compras/pedidos`, {
    headers,
    data: {
      chaveComando: randomUUID(),
      fornecedorId: fornecedor,
      categoria: "Serviços",
      prazoEntrega: "2099-01-01",
      itens: [
        {
          descricaoServico: "Serviço contratado",
          unidade: "un",
          quantidade: "1",
          precoUnitario: "12.35",
        },
      ],
    },
  });
  expect(emissao.ok(), await emissao.text()).toBe(true);
  const pedido = (await emissao.json()).pedido;
  expect(
    (
      await page.request.post(`${api}/compras/pedidos/${pedido.id}/aprovacao`, {
        headers,
        data: { versao: 1 },
      })
    ).ok(),
  ).toBe(true);
  const resposta = await page.request.get(`${api}/orcamento/panorama`, { headers });
  expect(resposta.ok()).toBe(true);
  const panorama = await resposta.json();
  expect(panorama.totais).toEqual({
    previstoCentavos: 1000,
    comprometidoCentavos: 1235,
    realizadoCentavos: 0,
    saldoCentavos: -235,
    desvio: true,
  });
  expect(panorama.custos).toHaveLength(1);
  expect(panorama.custos[0].origem).toBe("Compras");
  const filtrado = await page.request.get(`${api}/orcamento/panorama?categoria=Materiais`, {
    headers,
  });
  expect(filtrado.ok()).toBe(true);
  expect((await filtrado.json()).custos).toHaveLength(0);
  await page.getByRole("link", { name: "Panorama financeiro", exact: true }).click();
  await page
    .getByRole("combobox", { name: "Obra do panorama financeiro", exact: true })
    .selectOption(f.obra);
  await expect(page.getByRole("alert").filter({ hasText: "Desvio financeiro:" })).toBeVisible();
  await expect(page.getByRole("cell", { name: "Compras", exact: true })).toBeVisible();
  expect((await new AxeBuilder({ page }).include("main").analyze()).violations).toEqual([]);
});
