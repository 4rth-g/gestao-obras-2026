import { test, expect, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { prepararManutencao, bancoManutencao } from "./apoio-manutencao.ts";
const raiz = "http://127.0.0.1:3000/api/planejamento/obras";
async function abrir(page: Page, obra: string, atividade: string) {
  await page.getByRole("link", { name: "Execução", exact: true }).click();
  await page.getByLabel("Obra da execução", { exact: true }).selectOption(obra);
  // A troca de Obra recria o painel e sua visualização inicial é Lista.
  await expect(page.locator(`#execucao-${atividade}`)).toBeVisible();
  await page.getByRole("button", { name: "Barras", exact: true }).click();
  await expect(
    page.getByRole("region", { name: "Cronograma em barras", exact: true }),
  ).toBeVisible();
}
test("T-PEX-4: planejado, real e Marco em barras seguem os filtros sem alterar datas", async ({
  page,
}) => {
  const f = await prepararManutencao(page),
    headers = { authorization: `Bearer ${f.token}` };
  const criada = await page.request.post(`${raiz}/${f.obra}/atividades`, {
    headers,
    data: {
      etapaId: f.etapa,
      nome: "Atividade de prioridade alta",
      peso: 1,
      prioridade: "Alta",
      responsavelId: f.usuarioId,
      inicioPlanejado: "2027-02-01",
      terminoPlanejado: "2027-02-05",
    },
  });
  expect(criada.status()).toBe(201);
  const segunda = ((await criada.json()) as { atividade: { id: string } }).atividade;
  expect(
    (
      await page.request.post(`${raiz}/${f.obra}/marcos`, {
        headers,
        data: {
          nome: "Marco da escavação",
          natureza: "Controle",
          data: "2027-01-09",
          atividadeId: f.atividade,
        },
      })
    ).status(),
  ).toBe(201);
  await abrir(page, f.obra, f.atividade);
  const painel = page.getByRole("region", { name: "Cronograma em barras", exact: true });
  const primeira = painel.locator(`#barra-${f.atividade}`);
  await expect(primeira).toContainText("Planejado: 2027-01-04 a 2027-01-08");
  await expect(primeira).toContainText("em aberto");
  await expect(painel.getByText("Marco: Marco da escavação", { exact: true })).toBeVisible();
  const caixa = await primeira.locator(".pex-barra-planejada").boundingBox();
  expect(caixa?.width).toBeGreaterThan(0);
  await page.getByLabel("Prioridade no cronograma", { exact: true }).selectOption("Alta");
  await expect(painel.locator(`#barra-${f.atividade}`)).toHaveCount(0);
  await expect(painel.locator(`#barra-${segunda.id}`)).toBeVisible();
  await expect(painel.getByText("Marco: Marco da escavação", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Lista", exact: true }).click();
  await expect(page.locator(`#execucao-${segunda.id}`)).toBeVisible();
  await expect(page.getByLabel("Prioridade no cronograma", { exact: true })).toHaveValue("Alta");
  await page.getByRole("button", { name: "Barras", exact: true }).click();
  await page.getByLabel("Início do intervalo planejado", { exact: true }).fill("2027-02-02");
  await page.getByLabel("Fim do intervalo planejado", { exact: true }).fill("2027-02-04");
  await expect(painel.locator(`#barra-${segunda.id}`)).toContainText(
    "pode ocultar parte dos intervalos",
  );
  const b = bancoManutencao();
  await b.connect();
  try {
    expect(
      (
        await b.query(
          "SELECT inicio_planejado::text,termino_planejado::text,versao FROM atividade WHERE id=$1",
          [segunda.id],
        )
      ).rows[0],
    ).toEqual({ inicio_planejado: "2027-02-01", termino_planejado: "2027-02-05", versao: 1 });
  } finally {
    await b.end();
  }
});
test("Barras preservam formulário aberto e refletem conclusão gravada", async ({ page }) => {
  const f = await prepararManutencao(page);
  await abrir(page, f.obra, f.atividade);
  await page
    .locator(`#barra-${f.atividade}`)
    .getByRole("button", { name: "Atualizar progresso", exact: true })
    .click();
  const editor = page.getByRole("region", { name: "Progresso da Atividade", exact: true });
  await editor.getByLabel("Novo progresso (%)", { exact: true }).fill("100");
  await editor.getByLabel("Data de referência do progresso", { exact: true }).fill("2027-01-06");
  await editor.getByLabel("Data real de término", { exact: true }).fill("2027-01-08");
  await page.getByRole("button", { name: "Lista", exact: true }).click();
  await expect(editor.getByLabel("Data real de término", { exact: true })).toHaveValue(
    "2027-01-08",
  );
  await page.getByRole("button", { name: "Barras", exact: true }).click();
  await editor.getByRole("button", { name: "Salvar progresso", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Progresso atualizado." })).toBeVisible();
  await expect(page.locator(`#barra-${f.atividade}`)).toContainText("Concluída");
  await expect(page.locator(`#barra-${f.atividade}`)).toContainText(
    "Real: 2027-01-04 a 2027-01-08",
  );
  await expect(page.locator(`#barra-${f.atividade}`).locator(".pex-barra-aberta")).toHaveCount(0);
});
test("Barras têm alternativa textual, teclado e leitura de cancelados em tela pequena", async ({
  page,
}) => {
  const f = await prepararManutencao(page);
  const b = bancoManutencao();
  await b.connect();
  try {
    await b.query(
      "UPDATE atividade SET cancelada=true,motivo_cancelamento='Cancelamento de teste do cronograma',versao=versao+1 WHERE id=$1",
      [f.atividade],
    );
    await b.query(
      "INSERT INTO marco(id,obra_codigo,nome,data,natureza,cancelado) VALUES ($1,$2,'Marco cancelado de referência','2027-01-08','Controle',true)",
      [randomUUID(), f.obra],
    );
  } finally {
    await b.end();
  }
  await page.setViewportSize({ width: 375, height: 812 });
  await page.getByRole("link", { name: "Execução", exact: true }).click();
  await page.getByLabel("Obra da execução", { exact: true }).selectOption(f.obra);
  // A troca de Obra recria ExecucaoPlano; espere o painel da fixture antes de focar.
  await expect(page.locator(`#execucao-${f.atividade}`)).toContainText("Cancelada");
  const botao = page.getByRole("button", { name: "Barras", exact: true });
  await botao.focus();
  await expect(botao).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(botao).toHaveAttribute("aria-pressed", "true");
  const painel = page.getByRole("region", { name: "Cronograma em barras", exact: true });
  await expect(painel.locator(`#barra-${f.atividade}`)).toContainText("Cancelada");
  await expect(
    painel
      .locator(`#barra-${f.atividade}`)
      .getByRole("button", { name: "Atualizar progresso", exact: true }),
  ).toHaveCount(0);
  await expect(
    painel.getByText("Marco: Marco cancelado de referência", { exact: true }),
  ).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  expect(
    (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze()).violations,
  ).toEqual([]);
  await page.getByRole("button", { name: "Lista", exact: true }).focus();
  await page.keyboard.press("Space");
  await expect(page.locator(`#execucao-${f.atividade}`)).toBeVisible();
});
