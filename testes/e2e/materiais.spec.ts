import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

async function entrarComo(page: Page, usuario: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.locator("#username").fill(usuario);
  await page.locator("#password").fill("senha-dev");
  await page.locator("#kc-login").click();
  await expect(page.getByRole("button", { name: "Sair" })).toBeVisible();
}

test("UC-MAT-01 e UC-MAT-02: tela de movimentações carrega com formulários acessíveis", async ({
  page,
}) => {
  await entrarComo(page, "gestor.dev");
  await page.getByRole("link", { name: "Obras" }).click();

  const nomeObra = `Obra Materiais ${Date.now()}`;
  await page.getByLabel("Nome").fill(nomeObra);
  await page.getByLabel("Tipo").selectOption("residencial");
  await page.getByLabel("Cidade").fill("Aracaju");
  await page.getByLabel("UF").selectOption("SE");
  await page.getByLabel("Início previsto").fill("2027-01-10");
  await page.getByLabel("Término previsto").fill("2027-12-20");
  await page.getByRole("button", { name: "Cadastrar" }).click();
  await expect(page.getByText(/cadastrada\./)).toBeVisible();

  await page.getByRole("link", { name: "Materiais" }).click();
  await expect(
    page.getByRole("heading", { name: "Materiais e Estoque — Movimentações", level: 1 }),
  ).toBeVisible();

  const seletorObra = page.getByLabel("Obra");
  const codigoObra = await seletorObra
    .locator("option")
    .filter({ hasText: nomeObra })
    .getAttribute("value");
  await seletorObra.selectOption(codigoObra ?? "");
  await expect(
    page.getByRole("heading", { name: "Registrar Saída para Atividade (T-MAT-3)", level: 2 }),
  ).toBeVisible();
  await expect(page.getByLabel("Atividade vinculada")).toBeVisible();

  const resultado = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(resultado.violations).toEqual([]);
});
