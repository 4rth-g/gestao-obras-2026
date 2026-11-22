import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import type { DependenciaPersistida } from "../../src/planejamento/entity/esquema-dependencia.ts";
import { bancoManutencao, prepararManutencao } from "./apoio-manutencao.ts";
const raiz = "http://127.0.0.1:3000/api/planejamento/obras";
async function preparar(page: Page) {
  const f = await prepararManutencao(page);
  const ids: string[] = [];
  for (const [nome, inicioPlanejado, terminoPlanejado] of [
    ["Sucessora de teste", "2027-01-04", "2027-01-08"],
    ["Terceira Atividade", "2027-01-11", "2027-01-15"],
  ]) {
    const r = await page.request.post(`${raiz}/${f.obra}/atividades`, {
      headers: { authorization: `Bearer ${f.token}` },
      data: {
        etapaId: f.etapa,
        nome,
        inicioPlanejado,
        terminoPlanejado,
        peso: 1,
        prioridade: "Normal",
        responsavelId: f.usuarioId,
      },
    });
    expect(r.status()).toBe(201);
    ids.push(((await r.json()) as { atividade: { id: string } }).atividade.id);
  }
  return { ...f, segunda: ids[0]!, terceira: ids[1]! };
}
async function abrir(page: Page, obra: string) {
  await page.getByRole("link", { name: "Dependências", exact: true }).click();
  await page.getByLabel("Obra das dependências", { exact: true }).selectOption(obra);
  await expect(
    page.getByRole("region", { name: "Cadastrar dependência", exact: true }),
  ).toBeVisible();
}
async function ler(page: Page, obra: string, token: string) {
  const r = await page.request.get(`${raiz}/${obra}/dependencias`, {
    headers: { authorization: `Bearer ${token}` },
  });
  expect(r.status()).toBe(200);
  return (await r.json()) as {
    dependencias: DependenciaPersistida[];
    coerencia: { conflitos: unknown[]; ciclo: string[] };
  };
}

test("UC-PEX-02: apresenta conflito, ajusta datas por ação explícita, edita e exclui relação", async ({
  page,
}) => {
  const f = await preparar(page);
  await abrir(page, f.obra);
  const form = page.getByRole("region", { name: "Cadastrar dependência", exact: true });
  await form.getByLabel("Atividade predecessora", { exact: true }).selectOption(f.atividade);
  await form.getByLabel("Atividade sucessora", { exact: true }).selectOption(f.segunda);
  await form.getByRole("button", { name: "Cadastrar dependência", exact: true }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Dependência cadastrada." }),
  ).toBeVisible();
  await expect(page.getByText(/Data mínima: 2027-01-11/)).toBeVisible();
  await expect(page.getByText(/Diferença: 5 dia/)).toBeVisible();
  const dependencia = (await ler(page, f.obra, f.token)).dependencias[0]!;
  const banco = bancoManutencao();
  await banco.connect();
  try {
    expect(
      (await banco.query("SELECT inicio_planejado::text FROM atividade WHERE id=$1", [f.segunda]))
        .rows[0].inicio_planejado,
    ).toBe("2027-01-04");
  } finally {
    await banco.end();
  }
  await page.getByRole("link", { name: "Ajustar datas da sucessora", exact: true }).click();
  expect(new URL(page.url()).searchParams.get("obra")).toBe(f.obra);
  const card = page.locator(`#atividade-${f.segunda}`);
  await card.getByRole("button", { name: "Editar atividade", exact: true }).click();
  await card.getByLabel("Início planejado na edição", { exact: true }).fill("2027-01-11");
  await card.getByLabel("Término planejado na edição", { exact: true }).fill("2027-01-15");
  await card.getByRole("button", { name: "Salvar alterações", exact: true }).click();
  await expect(card.getByRole("status")).toHaveText("Alterações salvas.");
  await page.goBack();
  await expect(
    page.getByText("Nenhum conflito de datas nas Dependências vigentes.", { exact: true }),
  ).toBeVisible();
  await page
    .locator(`#dependencia-${dependencia.id}`)
    .getByRole("button", { name: "Editar dependência", exact: true })
    .click();
  const editor = page.getByRole("region", { name: "Editar dependência", exact: true });
  await editor.getByLabel("Tipo de dependência", { exact: true }).selectOption("Término-Término");
  await editor.getByLabel("Defasagem em dias úteis", { exact: true }).fill("-2");
  await editor
    .getByRole("button", { name: "Salvar alterações da dependência", exact: true })
    .click();
  await expect(page.getByRole("status").filter({ hasText: "Dependência alterada." })).toBeVisible();
  expect((await ler(page, f.obra, f.token)).dependencias[0]).toMatchObject({
    id: dependencia.id,
    tipo: "Término-Término",
    defasagem: -2,
    versao: 2,
  });
  await page
    .locator(`#dependencia-${dependencia.id}`)
    .getByRole("button", { name: "Excluir dependência", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Confirmar exclusão da dependência", exact: true })
    .click();
  await expect(page.getByRole("status").filter({ hasText: "Dependência excluída." })).toBeVisible();
  await page.reload();
  await expect(
    page.getByText("A Obra ainda não possui Dependências.", { exact: true }),
  ).toBeVisible();
  const b = bancoManutencao();
  await b.connect();
  try {
    expect(
      (await b.query("SELECT * FROM dependencia WHERE obra_codigo=$1", [f.obra])).rowCount,
    ).toBe(0);
    expect(
      (await b.query("SELECT inicio_planejado::text FROM atividade WHERE id=$1", [f.segunda]))
        .rows[0].inicio_planejado,
    ).toBe("2027-01-11");
    const h = (
      await b.query(
        "SELECT acao,autor_id FROM historico_plano WHERE obra_codigo=$1 AND acao LIKE 'Dependência%'",
        [f.obra],
      )
    ).rows;
    expect(h.map((r) => r.acao).sort()).toEqual(
      ["Dependência cadastrada", "Dependência alterada", "Dependência excluída"].sort(),
    );
    expect(h.every((r) => r.autor_id === f.usuarioId)).toBe(true);
  } finally {
    await b.end();
  }
  expect(
    (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze()).violations,
  ).toEqual([]);
});

test("RF-PEX-12/13: rejeita autorreferência e ciclos diretos, indiretos e por edição", async ({
  page,
}) => {
  const f = await preparar(page);
  await abrir(page, f.obra);
  const form = page.getByRole("region", { name: "Cadastrar dependência", exact: true });
  await form.getByLabel("Atividade predecessora", { exact: true }).selectOption(f.atividade);
  await form.getByLabel("Atividade sucessora", { exact: true }).selectOption(f.atividade);
  await form.getByRole("button", { name: "Cadastrar dependência", exact: true }).click();
  await expect(form.getByRole("alert")).toContainText("não pode depender dela mesma");
  await form.getByLabel("Atividade sucessora", { exact: true }).selectOption(f.segunda);
  await form.getByLabel("Tipo de dependência", { exact: true }).selectOption("Início-Início");
  await form.getByRole("button", { name: "Cadastrar dependência", exact: true }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Dependência cadastrada." }),
  ).toBeVisible();
  const headers = { authorization: `Bearer ${f.token}` };
  const payload = { tipo: "Início-Início", defasagem: 0 };
  const direta = await page.request.post(`${raiz}/${f.obra}/dependencias`, {
    headers,
    data: { ...payload, predecessoraId: f.segunda, sucessoraId: f.atividade },
  });
  expect(direta.status()).toBe(409);
  expect(await direta.json()).toMatchObject({ tipo: "Ciclo" });
  expect(
    (
      await page.request.post(`${raiz}/${f.obra}/dependencias`, {
        headers,
        data: { ...payload, predecessoraId: f.segunda, sucessoraId: f.terceira },
      })
    ).status(),
  ).toBe(201);
  const indireta = await page.request.post(`${raiz}/${f.obra}/dependencias`, {
    headers,
    data: { ...payload, predecessoraId: f.terceira, sucessoraId: f.atividade },
  });
  expect(indireta.status()).toBe(409);
  expect(await indireta.json()).toMatchObject({
    tipo: "Ciclo",
    atividadeIds: expect.arrayContaining([f.atividade, f.segunda, f.terceira]),
  });
  const primeiro = (await ler(page, f.obra, f.token)).dependencias.find(
    (d) => d.predecessoraId === f.atividade,
  )!;
  expect(
    (
      await page.request.patch(`${raiz}/${f.obra}/dependencias/${primeiro.id}`, {
        headers,
        data: { ...payload, versao: 1, predecessoraId: f.terceira, sucessoraId: f.segunda },
      })
    ).status(),
  ).toBe(409);
  const estado = await ler(page, f.obra, f.token);
  expect(estado.dependencias).toHaveLength(2);
  expect(estado.coerencia.ciclo).toEqual([]);
  expect(estado.dependencias.find((d) => d.id === primeiro.id)).toMatchObject({
    versao: 1,
    predecessoraId: f.atividade,
    sucessoraId: f.segunda,
  });
  const b = bancoManutencao();
  await b.connect();
  try {
    expect(
      (
        await b.query(
          "SELECT * FROM historico_plano WHERE obra_codigo=$1 AND acao LIKE 'Dependência%'",
          [f.obra],
        )
      ).rowCount,
    ).toBe(2);
  } finally {
    await b.end();
  }
});

test("RF-PEX-39: preserva formulário de Dependência e exige recarga da versão atual", async ({
  page,
}) => {
  const f = await preparar(page);
  const headers = { authorization: `Bearer ${f.token}` };
  const dados = {
    predecessoraId: f.atividade,
    sucessoraId: f.segunda,
    tipo: "Início-Início",
    defasagem: 0,
  };
  const criacao = await page.request.post(`${raiz}/${f.obra}/dependencias`, {
    headers,
    data: dados,
  });
  expect(criacao.status()).toBe(201);
  const dep = ((await criacao.json()) as { dependencia: DependenciaPersistida }).dependencia;
  await abrir(page, f.obra);
  await page
    .locator(`#dependencia-${dep.id}`)
    .getByRole("button", { name: "Editar dependência", exact: true })
    .click();
  const editor = page.getByRole("region", { name: "Editar dependência", exact: true });
  await editor.getByLabel("Defasagem em dias úteis", { exact: true }).fill("2");
  expect(
    (
      await page.request.patch(`${raiz}/${f.obra}/dependencias/${dep.id}`, {
        headers,
        data: { ...dados, versao: 1, defasagem: 3 },
      })
    ).status(),
  ).toBe(200);
  await editor
    .getByRole("button", { name: "Salvar alterações da dependência", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("alterada por outra pessoa");
  await expect(editor.getByLabel("Defasagem em dias úteis", { exact: true })).toHaveValue("2");
  page.once("dialog", (d) => d.accept());
  await editor.getByRole("button", { name: "Recarregar dependência atual", exact: true }).click();
  await expect(editor.getByLabel("Defasagem em dias úteis", { exact: true })).toHaveValue("3");
  await editor.getByLabel("Defasagem em dias úteis", { exact: true }).fill("1");
  await editor
    .getByRole("button", { name: "Salvar alterações da dependência", exact: true })
    .click();
  await expect(page.getByRole("status").filter({ hasText: "Dependência alterada." })).toBeVisible();
  expect(
    (await ler(page, f.obra, f.token)).dependencias.find((d) => d.id === dep.id),
  ).toMatchObject({ versao: 3, defasagem: 1 });
});

test("Duas inclusões opostas simultâneas não gravam um ciclo", async ({ page }) => {
  const f = await preparar(page);
  const headers = { authorization: `Bearer ${f.token}` };
  const base = { tipo: "Início-Início", defasagem: 0 };
  const respostas = await Promise.all([
    page.request.post(`${raiz}/${f.obra}/dependencias`, {
      headers,
      data: { ...base, predecessoraId: f.atividade, sucessoraId: f.segunda },
    }),
    page.request.post(`${raiz}/${f.obra}/dependencias`, {
      headers,
      data: { ...base, predecessoraId: f.segunda, sucessoraId: f.atividade },
    }),
  ]);
  expect(respostas.map((r) => r.status()).sort((a, b) => a - b)).toEqual([201, 409]);
  const rejeitada = respostas.find((r) => r.status() === 409);
  if (!rejeitada) throw new Error("Uma das inclusões deveria ter sido rejeitada.");
  expect(await rejeitada.json()).toMatchObject({ tipo: "Ciclo" });
  const estado = await ler(page, f.obra, f.token);
  expect(estado.dependencias).toHaveLength(1);
  expect(estado.coerencia.ciclo).toEqual([]);
  const banco = bancoManutencao();
  await banco.connect();
  try {
    expect(
      (
        await banco.query(
          "SELECT * FROM historico_plano WHERE obra_codigo=$1 AND acao LIKE 'Dependência%'",
          [f.obra],
        )
      ).rowCount,
    ).toBe(1);
  } finally {
    await banco.end();
  }
});
