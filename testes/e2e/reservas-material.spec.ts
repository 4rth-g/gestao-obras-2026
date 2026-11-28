import { randomUUID } from "node:crypto";
import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { prepararManutencao, bancoManutencao } from "./apoio-manutencao.ts";
test.setTimeout(60000);
async function preparar(page: Page) {
  const f = await prepararManutencao(page),
    deposito = randomUUID(),
    material = randomUUID();
  const db = bancoManutencao();
  await db.connect();
  try {
    await db.query("INSERT INTO deposito(id,obra_codigo,nome) VALUES($1,$2,'Reservas E2E')", [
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
  const headers = { authorization: `Bearer ${f.token}` };
  const entrada = await page.request.post("http://127.0.0.1:3000/api/materiais/entradas", {
    headers,
    data: { obraCodigo: f.obra, depositoId: deposito, materialId: material, quantidade: 10 },
  });
  expect(entrada.ok(), await entrada.text()).toBe(true);
  return {
    ...f,
    deposito,
    material,
    headers,
    base: `http://127.0.0.1:3000/api/materiais/obras/${f.obra}/reservas`,
  };
}
const dados = (
  f: { deposito: string; material: string; atividade: string },
  quantidade = "2.125",
) => ({
  chaveComando: randomUUID(),
  depositoId: f.deposito,
  materialId: f.material,
  atividadeId: f.atividade,
  quantidade,
  validade: "2099-01-01",
});
test("MAT-03: reserva e cancela pela tela com histórico, precisão e acessibilidade", async ({
  page,
}) => {
  const f = await preparar(page);
  await page.getByRole("link", { name: "Reservas de materiais", exact: true }).click();
  await page.getByRole("combobox", { name: "Obra da reserva", exact: true }).selectOption(f.obra);
  await page
    .getByRole("combobox", { name: "Depósito da reserva", exact: true })
    .selectOption(f.deposito);
  await page
    .getByRole("combobox", { name: "Material da reserva", exact: true })
    .selectOption(f.material);
  await page
    .getByRole("combobox", { name: "Atividade da reserva", exact: true })
    .selectOption(f.atividade);
  await page.getByLabel("Quantidade reservada", { exact: true }).fill("2.125");
  await page.getByLabel("Validade da reserva").fill("2099-01-01");
  await page.getByRole("button", { name: "Confirmar reserva de material" }).click();
  await expect(page.getByRole("status")).toHaveText("Reserva Ativa");
  const db = bancoManutencao();
  await db.connect();
  try {
    const reservas = (
      await db.query("SELECT * FROM reserva_material WHERE obra_codigo=$1", [f.obra])
    ).rows;
    expect(reservas).toHaveLength(1);
    expect(reservas[0].quantidade_reservada).toBe("2.1250");
    expect(
      (
        await db.query(
          "SELECT saldo_fisico::text FROM deposito_material WHERE deposito_id=$1 AND material_id=$2",
          [f.deposito, f.material],
        )
      ).rows[0].saldo_fisico,
    ).toBe("10.0000");
    expect(
      (
        await db.query("SELECT * FROM referencia_etapa WHERE chave=$1", [
          `reserva-material:${reservas[0].id}`,
        ])
      ).rowCount,
    ).toBe(1);
  } finally {
    await db.end();
  }
  expect((await new AxeBuilder({ page }).include("main").analyze()).violations).toEqual([]);
  await page.getByRole("button", { name: /^Cancelar reserva / }).click();
  await expect(page.getByRole("status")).toHaveText("Reserva Cancelada");
  const fim = bancoManutencao();
  await fim.connect();
  try {
    expect(
      (
        await fim.query(
          "SELECT operacao FROM historico_reserva_material h JOIN reserva_material r ON r.id=h.reserva_id WHERE r.obra_codigo=$1 ORDER BY h.instante",
          [f.obra],
        )
      ).rows.map((r) => r.operacao),
    ).toEqual(["Reserva", "Cancelamento"]);
  } finally {
    await fim.end();
  }
});
test("MAT-03: duas reservas concorrentes não ultrapassam saldo e replay não duplica", async ({
  page,
}) => {
  const f = await preparar(page),
    a = dados(f, "7"),
    b = dados(f, "7");
  const respostas = await Promise.all(
    [a, b].map((data) => page.request.post(f.base, { headers: f.headers, data })),
  );
  expect(respostas.map((r) => r.status()).sort()).toEqual([201, 409]);
  const vencedor = respostas[0]!.ok() ? a : b;
  expect((await page.request.post(f.base, { headers: f.headers, data: vencedor })).ok()).toBe(true);
  const db = bancoManutencao();
  await db.connect();
  try {
    expect(
      (await db.query("SELECT * FROM reserva_material WHERE obra_codigo=$1", [f.obra])).rowCount,
    ).toBe(1);
  } finally {
    await db.end();
  }
});
test("MAT-03: expiração libera disponibilidade e mantém histórico", async ({ page }) => {
  const f = await preparar(page),
    r = await page.request.post(f.base, { headers: f.headers, data: dados(f, "9") });
  expect(r.ok()).toBe(true);
  const reserva = (await r.json()).reserva;
  const db = bancoManutencao();
  await db.connect();
  try {
    await db.query("UPDATE reserva_material SET validade='2000-01-01' WHERE id=$1", [reserva.id]);
  } finally {
    await db.end();
  }
  const lista = await page.request.get(f.base, { headers: f.headers });
  expect(lista.ok()).toBe(true);
  const body = await lista.json();
  expect(body.reservas[0].situacao).toBe("Expirada");
  expect(body.historico.some((h: { operacao: string }) => h.operacao === "Expiração")).toBe(true);
  const nova = await page.request.post(f.base, { headers: f.headers, data: dados(f, "10") });
  expect(nova.ok(), await nova.text()).toBe(true);
});
test("MAT-03: validade passada, atividade externa e cancelamento desatualizado são recusados", async ({
  page,
}) => {
  const f = await preparar(page),
    d = dados(f);
  expect(
    (
      await page.request.post(f.base, {
        headers: f.headers,
        data: { ...d, validade: "2000-01-01" },
      })
    ).status(),
  ).toBe(400);
  expect(
    (
      await page.request.post(f.base, {
        headers: f.headers,
        data: { ...d, atividadeId: randomUUID() },
      })
    ).status(),
  ).toBe(400);
  const r = await page.request.post(f.base, { headers: f.headers, data: d });
  expect(r.ok()).toBe(true);
  const reserva = (await r.json()).reserva;
  expect(
    (
      await page.request.post(`${f.base}/${reserva.id}/cancelamento`, {
        headers: f.headers,
        data: { versao: 8 },
      })
    ).status(),
  ).toBe(409);
});
