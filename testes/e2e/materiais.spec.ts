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

test("UC-MAT-01: tela de Materiais e Estoque carrega sem violações de acessibilidade", async ({
  page,
}) => {
  await entrarComo(page, "gestor.dev");
  await page.getByRole("link", { name: "Materiais" }).click();
  await expect(
    page.getByRole("heading", {
      name: "Materiais e Estoque — Entradas e Transferências",
      level: 1,
    }),
  ).toBeVisible();

  const resultado = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(resultado.violations).toEqual([]);
});
