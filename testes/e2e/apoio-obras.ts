import { expect, type Page } from "@playwright/test";

/** Usuários de teste do realm de desenvolvimento (infra/keycloak), senha senha-dev. */
export async function entrarComo(page: Page, usuario: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.locator("#username").fill(usuario);
  await page.locator("#password").fill("senha-dev");
  await page.locator("#kc-login").click();
  await expect(page.getByRole("button", { name: "Sair" })).toBeVisible();
}

/** CPF válido e novo a cada execução: o documento do Proprietário é único (RF-OBR-08). */
export function gerarCpf(): string {
  const digitos = Array.from({ length: 9 }, () => Math.floor(Math.random() * 10));
  for (const peso of [10, 11]) {
    const soma = digitos.reduce((total, digito, posicao) => total + digito * (peso - posicao), 0);
    digitos.push(((soma * 10) % 11) % 10);
  }
  return digitos.join("");
}

export const sufixoUnico = () => String(Date.now()).slice(-7);

/**
 * UC-OBR-01 pela tela T-OBR-2, com endereço e um Proprietário novo cadastrado na própria
 * tela (A1). Devolve o código gerado (OBR-AAAA-NNN).
 */
export async function cadastrarObra(page: Page, nome: string): Promise<string> {
  await page.getByRole("link", { name: "Obras", exact: true }).click();
  await page.getByLabel("Nome", { exact: true }).fill(nome);
  await page.getByLabel(/^Tipo/).selectOption("residencial");
  await page.getByLabel("Cidade").fill("Aracaju");
  await page.getByLabel(/^UF/).selectOption("SE");
  await page.getByLabel("Logradouro").fill("Rua das Flores");
  await page.getByLabel("Número (ou S/N)").fill("100");
  await page.getByLabel("Bairro").fill("Centro");
  await page.getByLabel("CEP").fill("49010000");

  await page.getByLabel("CPF ou CNPJ do proprietário").fill(gerarCpf());
  await page.getByRole("button", { name: "Buscar proprietário" }).click();
  await expect(page.getByText("Nenhum proprietário com esse documento")).toBeVisible();
  await page.getByLabel("Nome (razão social, para pessoa jurídica)").fill("Maria Proprietária");
  await page.getByRole("button", { name: "Cadastrar proprietário" }).click();
  await expect(page.getByText("Proprietário: Maria Proprietária")).toBeVisible();

  await page.getByLabel("Início previsto").fill("2027-01-10");
  await page.getByLabel("Término previsto").fill("2027-12-20");
  await page.getByRole("button", { name: "Cadastrar", exact: true }).click();

  const aviso = page.getByText(/Obra OBR-\d{4}-\d{3,} cadastrada\./);
  await expect(aviso).toBeVisible();
  return (await aviso.textContent())!.match(/OBR-\d{4}-\d{3,}/)![0];
}

/** Abre o panorama da obra (T-OBR-3) pelo link da lista. */
export async function abrirObra(page: Page, codigo: string) {
  await page.getByRole("link", { name: "Obras", exact: true }).click();
  await page.getByRole("link", { name: codigo }).click();
  await expect(page.getByRole("heading", { level: 1, name: new RegExp(codigo) })).toBeVisible();
}

/** Valor de um cartão do panorama (<dt> rótulo, <dd> valor). */
export const cartao = (page: Page, rotulo: string) =>
  page.locator("dt", { hasText: rotulo }).locator("xpath=following-sibling::dd[1]");
