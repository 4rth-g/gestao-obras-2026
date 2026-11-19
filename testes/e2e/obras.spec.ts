import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

/** Usuários de teste do realm de desenvolvimento (infra/keycloak). */
async function entrarComo(page: Page, usuario: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.locator("#username").fill(usuario);
  await page.locator("#password").fill("senha-dev");
  await page.locator("#kc-login").click();
  await expect(page.getByRole("button", { name: "Sair" })).toBeVisible();
}

test("UC-OBR-01: gestor cadastra obra e ela aparece na lista", async ({ page }) => {
  await entrarComo(page, "gestor.dev");
  await page.getByRole("link", { name: "Obras" }).click();

  const nome = `Residencial E2E ${Date.now()}`;
  await page.getByLabel("Nome").fill(nome);
  await page.getByLabel("Tipo").selectOption("residencial");
  await page.getByLabel("Cidade").fill("Aracaju");
  await page.getByLabel("UF").selectOption("SE");
  await page.getByLabel("Início previsto").fill("2027-01-10");
  await page.getByLabel("Término previsto").fill("2027-12-20");
  await page.getByRole("button", { name: "Cadastrar" }).click();

  await expect(page.getByText(/cadastrada\./)).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: nome })).toBeVisible();
});

test("perfil Padrão não cadastra obra (autorização no backend)", async ({ page }) => {
  await entrarComo(page, "padrao.dev");
  await page.getByRole("link", { name: "Obras" }).click();
  await page.getByLabel("Nome").fill(`Tentativa ${Date.now()}`);
  await page.getByLabel("Cidade").fill("Aracaju");
  await page.getByLabel("Início previsto").fill("2027-01-10");
  await page.getByLabel("Término previsto").fill("2027-12-20");
  await page.getByRole("button", { name: "Cadastrar" }).click();
  await expect(page.getByText(/não permite cadastrar obras/)).toBeVisible();
});

test("tela de Obras sem violações de acessibilidade (axe-core)", async ({ page }) => {
  await entrarComo(page, "gestor.dev");
  await page.getByRole("link", { name: "Obras" }).click();
  await expect(page.getByRole("heading", { name: "Obras", level: 1 })).toBeVisible();
  const resultado = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(resultado.violations).toEqual([]);
});
