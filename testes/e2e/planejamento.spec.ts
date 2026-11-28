import { expect, test } from "@playwright/test";
import { cadastrarObra } from "./apoio-obras.ts";
import AxeBuilder from "@axe-core/playwright";

test("recorte do UC-PEX-01: Administrador cadastra etapa e a consulta após recarregar", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.locator("#username").fill("admin.dev");
  await page.locator("#password").fill("senha-dev");
  await page.locator("#kc-login").click();
  await expect(page.getByRole("button", { name: "Sair" })).toBeVisible();
  // Cadastro completo da obra (endereço e proprietário, UC-OBR-01) pelo helper de Obras.
  const nomeObra = `Planejamento E2E ${Date.now()}`;
  await cadastrarObra(page, nomeObra);
  await page.getByRole("link", { name: "Planejamento", exact: true }).click();
  const opcao = page.getByRole("option").filter({ hasText: nomeObra });
  await expect(opcao).toHaveCount(1);
  const codigo = await opcao.getAttribute("value");
  if (!codigo) throw new Error("Obra cadastrada não apareceu no planejamento.");
  await page.getByLabel("Obra", { exact: true }).selectOption(codigo);
  await expect(page).toHaveURL(new RegExp(`obra=${codigo}(?:&|$)`));
  // A data inicial da Obra nova confirma que seu formulário já foi montado.
  await expect(page.getByLabel("Início planejado", { exact: true })).toHaveValue("2027-01-10");
  await page.getByLabel("Nome da etapa").fill("Fundação E2E");
  await page.getByLabel("Início planejado").fill("2027-01-11");
  await page.getByLabel("Término planejado").fill("2027-02-26");
  await page.getByRole("button", { name: "Cadastrar etapa", exact: true }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Etapa PEX-ETA-001 cadastrada." }),
  ).toHaveText("Etapa PEX-ETA-001 cadastrada.");
  await page.reload();
  await page.getByLabel("Obra", { exact: true }).selectOption(codigo);
  await expect(
    page.getByRole("listitem").filter({ hasText: "PEX-ETA-001 — Fundação E2E" }),
  ).toBeVisible();
  const acessibilidade = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(acessibilidade.violations).toEqual([]);
});
