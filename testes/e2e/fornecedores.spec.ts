//Cobre o fluxo principal do UC-COM-03 (cadastro, listagem e consulta de histórico de pedidos), bloqueio no backend para perfil Padrão e acessibilidade com axe-core. Usa um gerador de CNPJ matematicamente válido para evitar colisão de documento caso o teste rode mais de uma vez no mesmo banco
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

/** Gera um CNPJ válido diferente a cada execução do teste. */
function gerarCnpjValido(): string {
  const sufixo = String(Date.now()).slice(-8).padStart(8, "0");
  const base = `${sufixo}0001`.split("").map(Number);

  const calcularDigito = (digitos: number[], pesos: readonly number[]) => {
    const soma = digitos.reduce((acc, d, i) => acc + d * (pesos[i] ?? 0), 0);
    const resto = soma % 11;
    return resto < 2 ? 0 : 11 - resto;
  };

  const d1 = calcularDigito(base, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  const d2 = calcularDigito([...base, d1], [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return [...base, d1, d2].join("");
}

test("UC-COM-03: gestor cadastra fornecedor, visualiza na lista e consulta histórico", async ({
  page,
}) => {
  await entrarComo(page, "gestor.dev");
  await page.getByRole("link", { name: "Fornecedores" }).click();

  const nome = `Fornecedor E2E ${Date.now()}`;
  const cnpj = gerarCnpjValido();

  await page.getByLabel("Razão social ou nome").fill(nome);
  await page.getByLabel("Tipo de pessoa").selectOption("JURIDICA");
  await page.getByLabel("CPF ou CNPJ").fill(cnpj);
  await page.getByLabel("Telefone").fill("(79) 99999-0000");
  await page.getByLabel("E-mail").fill("contato@fornecedor.test");
  await page.getByRole("button", { name: "Cadastrar" }).click();

  await expect(page.getByText(/cadastrado\./)).toBeVisible();
  const item = page.getByRole("listitem").filter({ hasText: nome });
  await expect(item).toBeVisible();

  await item.getByRole("button", { name: "Ver pedidos" }).click();
  await expect(page.getByRole("heading", { name: "Histórico de pedidos" })).toBeVisible();
  await expect(page.getByText(/Nenhum pedido registrado/)).toBeVisible();
});

test("perfil Padrão não cadastra fornecedor (autorização no backend)", async ({ page }) => {
  await entrarComo(page, "padrao.dev");
  await page.getByRole("link", { name: "Fornecedores" }).click();

  await page.getByLabel("Razão social ou nome").fill(`Tentativa ${Date.now()}`);
  await page.getByLabel("Tipo de pessoa").selectOption("JURIDICA");
  await page.getByLabel("CPF ou CNPJ").fill(gerarCnpjValido());
  await page.getByRole("button", { name: "Cadastrar" }).click();

  await expect(page.getByText(/não permite cadastrar fornecedores/)).toBeVisible();
});

test("tela de Fornecedores sem violações de acessibilidade (axe-core)", async ({ page }) => {
  await entrarComo(page, "gestor.dev");
  await page.getByRole("link", { name: "Fornecedores" }).click();
  await expect(page.getByRole("heading", { name: "Fornecedores", level: 1 })).toBeVisible();
  const resultado = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(resultado.violations).toEqual([]);
});
