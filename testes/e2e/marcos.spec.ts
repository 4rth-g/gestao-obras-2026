import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { randomUUID } from "node:crypto";
import type { MarcoPersistido } from "../../src/planejamento/entity/esquema-marco.ts";
import { bancoManutencao, prepararManutencao } from "./apoio-manutencao.ts";
const raiz = "http://127.0.0.1:3000/api/planejamento";
async function abrirMarcos(page: Page, obra: string) {
  await page.getByRole("link", { name: "Marcos", exact: true }).click();
  await page.getByLabel("Obra dos marcos", { exact: true }).selectOption(obra);
  await expect(page.getByRole("heading", { name: "Marcos da Obra", exact: true })).toBeVisible();
}
async function sessao(page: Page) {
  return page.evaluate(() => {
    const chave = Object.keys(sessionStorage).find((c) => c.startsWith("oidc.user:"));
    if (!chave) throw new Error("Sessão OIDC ausente.");
    return JSON.parse(sessionStorage.getItem(chave) ?? "{}") as {
      profile: { sub: string };
      access_token: string;
    };
  });
}
async function marcos(page: Page, obra: string, token: string) {
  const r = await page.request.get(`${raiz}/obras/${obra}/marcos`, {
    headers: { authorization: `Bearer ${token}` },
  });
  expect(r.status()).toBe(200);
  return ((await r.json()) as { tipo: string; marcos: MarcoPersistido[] }).marcos;
}

test("RF-PEX-16: mantém Marcos, sincroniza vínculos e preserva cancelados", async ({ page }) => {
  const f = await prepararManutencao(page);
  const headers = { authorization: `Bearer ${f.token}` };
  const etapaCriada = await page.request.post(`${raiz}/obras/${f.obra}/etapas`, {
    headers,
    data: {
      nome: "Etapa do marco cancelado",
      ordem: 4,
      peso: 1,
      inicioPlanejado: "2027-01-04",
      terminoPlanejado: "2027-02-26",
    },
  });
  expect(etapaCriada.status()).toBe(201);
  const etapaExtra = ((await etapaCriada.json()) as { etapa: { id: string } }).etapa.id;
  await abrirMarcos(page, f.obra);
  const formulario = page.getByRole("region", { name: "Cadastrar marco", exact: true });
  await formulario.getByLabel("Nome do marco", { exact: true }).fill("Entrega ligada a etapa");
  await formulario.getByLabel("Data do marco", { exact: true }).fill("2027-01-09");
  await formulario.getByLabel("Natureza do marco", { exact: true }).selectOption("Entrega");
  await formulario.getByLabel("Tipo de vínculo do marco", { exact: true }).selectOption("etapa");
  await formulario.getByLabel("Vínculo do marco", { exact: true }).selectOption(f.vazia);
  await formulario.getByRole("button", { name: "Cadastrar marco", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Marco cadastrado." })).toBeVisible();
  const primeiro = (await marcos(page, f.obra, f.token)).find(
    (m) => m.nome === "Entrega ligada a etapa",
  );
  expect(primeiro).toBeTruthy();
  if (!primeiro) throw new Error("Marco cadastrado ausente.");
  expect(
    (
      await page.request.delete(`${raiz}/obras/${f.obra}/etapas/${f.vazia}`, {
        headers,
        data: { versao: 1 },
      })
    ).status(),
  ).toBe(409);
  await page
    .getByRole("listitem")
    .filter({ hasText: "Entrega ligada a etapa" })
    .getByRole("button", { name: "Editar marco", exact: true })
    .click();
  const editor = page.getByRole("region", { name: "Editar marco", exact: true });
  await editor.getByLabel("Nome do marco", { exact: true }).fill("Entrega ligada à atividade");
  await editor.getByLabel("Tipo de vínculo do marco", { exact: true }).selectOption("atividade");
  await editor.getByLabel("Vínculo do marco", { exact: true }).selectOption(f.atividade);
  await editor.getByRole("button", { name: "Salvar alterações do marco", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Marco alterado." })).toBeVisible();
  const alterado = (await marcos(page, f.obra, f.token)).find((m) => m.id === primeiro.id);
  expect(alterado?.atividadeId).toBe(f.atividade);
  expect(alterado?.etapaId).toBeUndefined();
  expect(alterado?.data).toBe("2027-01-09");
  expect(
    (
      await page.request.delete(`${raiz}/obras/${f.obra}/etapas/${f.vazia}`, {
        headers,
        data: { versao: 1 },
      })
    ).status(),
  ).toBe(200);
  await page
    .getByRole("listitem")
    .filter({ hasText: "Entrega ligada à atividade" })
    .getByRole("button", { name: "Cancelar marco", exact: true })
    .click();
  await page.getByRole("button", { name: "Confirmar cancelamento do marco", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Marco cancelado." })).toBeVisible();
  await formulario
    .getByLabel("Nome do marco", { exact: true })
    .fill("Marco com referência preservada");
  await formulario.getByLabel("Tipo de vínculo do marco", { exact: true }).selectOption("etapa");
  await formulario.getByLabel("Vínculo do marco", { exact: true }).selectOption(etapaExtra);
  await formulario.getByRole("button", { name: "Cadastrar marco", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Marco cadastrado." })).toBeVisible();
  await page
    .getByRole("listitem")
    .filter({ hasText: "Marco com referência preservada" })
    .getByRole("button", { name: "Cancelar marco", exact: true })
    .click();
  await page.getByRole("button", { name: "Confirmar cancelamento do marco", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Marco cancelado." })).toBeVisible();
  expect(
    (
      await page.request.delete(`${raiz}/obras/${f.obra}/etapas/${etapaExtra}`, {
        headers,
        data: { versao: 1 },
      })
    ).status(),
  ).toBe(409);
  await page.reload();
  await page.getByLabel("Obra dos marcos", { exact: true }).selectOption(f.obra);
  for (const nome of ["Entrega ligada à atividade", "Marco com referência preservada"]) {
    const card = page.getByRole("listitem").filter({ hasText: nome });
    await expect(card.getByText(/Cancelado/)).toBeVisible();
    await expect(card.getByRole("button", { name: "Editar marco", exact: true })).toHaveCount(0);
  }
  const banco = bancoManutencao();
  await banco.connect();
  try {
    const linha = (
      await banco.query("SELECT versao,etapa_id,atividade_id,cancelado FROM marco WHERE id=$1", [
        primeiro.id,
      ])
    ).rows[0];
    expect(linha).toMatchObject({
      versao: 3,
      etapa_id: null,
      atividade_id: f.atividade,
      cancelado: true,
    });
    expect(
      (
        await banco.query(
          "SELECT * FROM referencia_etapa WHERE obra_codigo=$1 AND origem='Marco'",
          [f.obra],
        )
      ).rowCount,
    ).toBe(1);
    const historico = (
      await banco.query(
        "SELECT autor_id FROM historico_plano WHERE obra_codigo=$1 AND acao LIKE 'Marco%'",
        [f.obra],
      )
    ).rows;
    expect(historico).toHaveLength(5);
    expect(historico.every((r) => r.autor_id === f.usuarioId)).toBe(true);
  } finally {
    await banco.end();
  }
  expect(
    (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze()).violations,
  ).toEqual([]);
});

test("RF-PEX-39: Marco alterado após abrir formulário exige recarga", async ({ page }) => {
  const f = await prepararManutencao(page);
  const headers = { authorization: `Bearer ${f.token}` };
  const dados = { nome: "Marco concorrente", data: "2027-01-09", natureza: "Controle" };
  const criacao = await page.request.post(`${raiz}/obras/${f.obra}/marcos`, {
    headers,
    data: dados,
  });
  expect(criacao.status()).toBe(201);
  const marco = ((await criacao.json()) as { marco: MarcoPersistido }).marco;
  await abrirMarcos(page, f.obra);
  await page
    .getByRole("listitem")
    .filter({ hasText: "Marco concorrente" })
    .getByRole("button", { name: "Editar marco", exact: true })
    .click();
  const editor = page.getByRole("region", { name: "Editar marco", exact: true });
  await editor.getByLabel("Nome do marco", { exact: true }).fill("Nome local não salvo");
  expect(
    (
      await page.request.patch(`${raiz}/obras/${f.obra}/marcos/${marco.id}`, {
        headers,
        data: { ...dados, versao: 1, nome: "Marco externo" },
      })
    ).status(),
  ).toBe(200);
  await editor.getByRole("button", { name: "Salvar alterações do marco", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("alterado por outra pessoa");
  await expect(editor.getByLabel("Nome do marco", { exact: true })).toHaveValue(
    "Nome local não salvo",
  );
  page.once("dialog", (dialog) => dialog.accept());
  await editor.getByRole("button", { name: "Recarregar marco atual", exact: true }).click();
  await expect(editor.getByLabel("Nome do marco", { exact: true })).toHaveValue("Marco externo");
  await editor.getByLabel("Nome do marco", { exact: true }).fill("Marco após recarga");
  await editor.getByRole("button", { name: "Salvar alterações do marco", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Marco alterado." })).toBeVisible();
  expect((await marcos(page, f.obra, f.token)).find((m) => m.id === marco.id)).toMatchObject({
    versao: 3,
    nome: "Marco após recarga",
  });
});

test("Cliente consulta Marcos da sua Obra sem acesso à estrutura detalhada", async ({
  page,
  browser,
}) => {
  const f = await prepararManutencao(page);
  const criacao = await page.request.post(`${raiz}/obras/${f.obra}/marcos`, {
    headers: { authorization: `Bearer ${f.token}` },
    data: {
      nome: "Entrega para consulta do Cliente",
      data: "2027-01-09",
      natureza: "Entrega",
      etapaId: f.vazia,
    },
  });
  expect(criacao.status()).toBe(201);
  const contexto = await browser.newContext({ locale: "pt-BR" });
  try {
    const cliente = await contexto.newPage();
    await cliente.goto(new URL("/", page.url()).href);
    await cliente.getByRole("button", { name: "Entrar", exact: true }).click();
    await cliente.locator("#username").fill("padrao.dev");
    await cliente.locator("#password").fill("senha-dev");
    await cliente.locator("#kc-login").click();
    await expect(cliente.getByRole("button", { name: "Sair", exact: true })).toBeVisible();
    const identidade = await sessao(cliente);
    const banco = bancoManutencao();
    await banco.connect();
    const outra = `NA-${Date.now()}`;
    try {
      await banco.query(
        "INSERT INTO vinculo_obra(id,obra_codigo,usuario_id,papel) VALUES ($1,$2,$3,'Cliente')",
        [randomUUID(), f.obra, identidade.profile.sub],
      );
      await banco.query(
        "INSERT INTO obra(codigo,nome,tipo,cidade,uf,inicio_previsto,termino_previsto) VALUES ($1,'Não vinculada ao Cliente','residencial','Aracaju','SE','2027-01-01','2027-12-31')",
        [outra],
      );
    } finally {
      await banco.end();
    }
    await abrirMarcos(cliente, f.obra);
    await expect(
      cliente.getByRole("listitem").filter({ hasText: "Entrega para consulta do Cliente" }),
    ).toBeVisible();
    await expect(cliente.getByRole("button", { name: "Cadastrar marco", exact: true })).toHaveCount(
      0,
    );
    await expect(cliente.getByRole("button", { name: "Editar marco", exact: true })).toHaveCount(0);
    const resumo = await marcos(cliente, f.obra, identidade.access_token);
    expect(resumo).toHaveLength(1);
    expect(resumo.every((m) => !("etapaId" in m) && !("atividadeId" in m))).toBe(true);
    const headers = { authorization: `Bearer ${identidade.access_token}` };
    for (const recurso of ["etapas", "atividades", "apoios-marcos", "dependencias", "linhas-base"])
      expect(
        (await cliente.request.get(`${raiz}/obras/${f.obra}/${recurso}`, { headers })).status(),
      ).toBe(403);
    expect((await cliente.request.get(`${raiz}/obras/${outra}/marcos`, { headers })).status()).toBe(
      403,
    );
    expect(
      (
        await cliente.request.post(`${raiz}/obras/${f.obra}/marcos`, {
          headers,
          data: { nome: "Tentativa do Cliente", data: "2027-01-09", natureza: "Controle" },
        })
      ).status(),
    ).toBe(403);
    const obras = await cliente.request.get(`${raiz}/marcos/obras`, { headers });
    const registros = ((await obras.json()) as { obras: { codigo: string }[] }).obras;
    expect(registros.some((o) => o.codigo === outra)).toBe(false);
    expect(
      (await new AxeBuilder({ page: cliente }).withTags(["wcag2a", "wcag2aa"]).analyze())
        .violations,
    ).toEqual([]);
  } finally {
    await contexto.close();
  }
});
