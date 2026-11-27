import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { abrirObra, cadastrarObra, cartao, entrarComo, sufixoUnico } from "./apoio-obras.ts";

// Um fluxo principal por caso de uso do módulo Obras e Projetos. Cada teste cria a sua obra.

test("UC-OBR-01 e 02: gestor cadastra obra com proprietário novo e ela aparece na lista", async ({
  page,
  browser,
}) => {
  await entrarComo(page, "gestor.dev");
  const nome = `Residencial E2E ${sufixoUnico()}`;
  const codigo = await cadastrarObra(page, nome);

  const linha = page.getByRole("row").filter({ hasText: codigo });
  await expect(linha).toContainText(nome);
  await expect(linha).toContainText("Em planejamento"); // RF-OBR-05
  await expect(linha).toContainText("Gabriel Gestor"); // RF-OBR-06

  // RF-OBR-14: o Administrador vê a obra mesmo sem vínculo com ela.
  const sessaoAdmin = await browser.newContext();
  const paginaAdmin = await sessaoAdmin.newPage();
  await entrarComo(paginaAdmin, "admin.dev");
  await paginaAdmin.getByRole("link", { name: "Obras", exact: true }).click();
  await expect(paginaAdmin.getByRole("link", { name: codigo })).toBeVisible();
  await sessaoAdmin.close();
});

test("UC-OBR-01: perfil Padrão não vê o formulário de cadastro", async ({ page }) => {
  await entrarComo(page, "padrao.dev");
  await page.getByRole("link", { name: "Obras", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Obras", level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: "Cadastrar", exact: true })).toHaveCount(0);
});

test("UC-OBR-03: panorama mostra endereço, proprietário, indicadores e histórico do cadastro", async ({
  page,
}) => {
  await entrarComo(page, "gestor.dev");
  const codigo = await cadastrarObra(page, `Panorama E2E ${sufixoUnico()}`);
  await abrirObra(page, codigo);

  await expect(page.getByText("Situação: Em planejamento")).toBeVisible();
  await expect(page.getByText("Rua das Flores, 100 – Centro")).toBeVisible();
  await expect(cartao(page, "Proprietário")).toContainText("Maria Proprietária");
  await expect(page.getByRole("heading", { name: "Indicadores" })).toBeVisible();

  await page.getByRole("button", { name: "Histórico" }).click();
  await expect(page.getByRole("table", { name: "Histórico da obra" })).toContainText(
    "Cadastro da obra",
  );
});

test("UC-OBR-04: altera os dados gerais com histórico por campo e recusa gravação sem mudança", async ({
  page,
}) => {
  await entrarComo(page, "gestor.dev");
  const nomeAntigo = `Dados E2E ${sufixoUnico()}`;
  const codigo = await cadastrarObra(page, nomeAntigo);
  await abrirObra(page, codigo);

  const nomeNovo = `${nomeAntigo} revisado`;
  await page.getByRole("button", { name: "Alterar dados gerais" }).click();
  await page.getByLabel("Nome", { exact: true }).fill(nomeNovo);
  await page.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(page.getByRole("status")).toHaveText("Dados da obra atualizados");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(nomeNovo);

  await page.getByRole("button", { name: "Histórico" }).click();
  const historico = page.getByRole("table", { name: "Histórico da obra" });
  await expect(historico).toContainText("Alteração de dados gerais");
  await expect(historico).toContainText(nomeAntigo);

  await page.getByRole("button", { name: "Alterar dados gerais" }).click();
  await page.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(page.getByRole("alert")).toHaveText("Nada foi alterado");
});

test("UC-OBR-05 e 07: obra só inicia com responsável técnico; depois executa e conclui", async ({
  page,
}) => {
  await entrarComo(page, "gestor.dev");
  const codigo = await cadastrarObra(page, `Situação E2E ${sufixoUnico()}`);
  await abrirObra(page, codigo);

  const alterarSituacao = async (destino: string) => {
    await page.getByRole("button", { name: "Alterar situação" }).click();
    await page.getByLabel("Nova situação").selectOption(destino);
    await page.getByRole("button", { name: "Confirmar" }).click();
  };

  // A1: sem responsável técnico, a obra não entra em execução (RF-OBR-22).
  await alterarSituacao("Em execução");
  await expect(page.getByRole("alert")).toHaveText(
    "Associe o responsável técnico antes de iniciar a obra",
  );

  // UC-OBR-07: cadastra o Profissional técnico e o associa à obra.
  const registro = sufixoUnico();
  const nomeTecnico = `Eng. E2E ${registro}`;
  await page.getByRole("button", { name: "Responsável técnico" }).click();
  await page.getByLabel("Nome", { exact: true }).fill(nomeTecnico);
  await page.getByLabel("Número de registro").fill(registro);
  await page.getByRole("button", { name: "Cadastrar", exact: true }).click();
  await expect(
    page.getByText("Profissional técnico cadastrado; busque-o para associar"),
  ).toBeVisible();
  await page.getByLabel("Busca", { exact: true }).fill(registro);
  await page.getByRole("button", { name: "Buscar", exact: true }).click();
  await page
    .getByRole("listitem")
    .filter({ hasText: nomeTecnico })
    .getByRole("button", { name: "Associar" })
    .click();
  await expect(cartao(page, "Responsável técnico")).toHaveText(nomeTecnico);

  await alterarSituacao("Em execução");
  await expect(page.getByRole("status")).toHaveText("Situação alterada para Em execução");
  await alterarSituacao("Concluída");
  await expect(page.getByRole("status")).toHaveText("Situação alterada para Concluída");
  // Obra encerrada: não há mais transição possível.
  await expect(page.getByRole("button", { name: "Alterar situação" })).toHaveCount(0);
});

test("UC-OBR-06: gestor vincula e revoga um usuário; o vínculo dá acesso à obra", async ({
  page,
  browser,
}) => {
  await entrarComo(page, "gestor.dev");
  const codigo = await cadastrarObra(page, `Vínculos E2E ${sufixoUnico()}`);
  await abrirObra(page, codigo);

  await page.getByRole("button", { name: "Vínculos" }).click();
  await page.getByLabel("Buscar usuário (nome, login ou e-mail)").fill("Paula");
  await page.getByRole("button", { name: "Buscar", exact: true }).click();
  await page.getByLabel(/^Usuário/).selectOption({ label: "Paula Padrão" });
  await page.getByLabel("Papel").selectOption("Integrante da equipe");
  await page.getByRole("button", { name: "Vincular" }).click();
  const linhaPaula = page
    .getByRole("table", { name: "Vínculos ativos" })
    .getByRole("row")
    .filter({ hasText: "Paula Padrão" });
  await expect(linhaPaula).toContainText("Integrante da equipe");

  // RF-OBR-13: com o vínculo, a Paula passa a ver a obra na lista.
  const sessaoPaula = await browser.newContext();
  const paginaPaula = await sessaoPaula.newPage();
  await entrarComo(paginaPaula, "padrao.dev");
  await paginaPaula.getByRole("link", { name: "Obras", exact: true }).click();
  await expect(paginaPaula.getByRole("link", { name: codigo })).toBeVisible();
  await sessaoPaula.close();

  await linhaPaula.getByRole("button", { name: "Revogar" }).click();
  await expect(linhaPaula).toHaveCount(0);
});

test("tela de Obras sem violações de acessibilidade (axe-core)", async ({ page }) => {
  await entrarComo(page, "gestor.dev");
  await page.getByRole("link", { name: "Obras", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Obras", level: 1 })).toBeVisible();
  const resultado = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(resultado.violations).toEqual([]);
});
