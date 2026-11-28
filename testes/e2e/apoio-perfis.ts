import { expect, type Page } from "@playwright/test";
export async function entrarPerfil(page: Page, nome: "padrao.dev" | "gestor.dev") {
  await page.goto("/");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await page.locator("#username").fill(nome);
  await page.locator("#password").fill("senha-dev");
  await page.locator("#kc-login").click();
  await expect(page.getByRole("button", { name: "Sair", exact: true })).toBeVisible();
  return page.evaluate(() => {
    const chave = Object.keys(sessionStorage).find((c) => c.startsWith("oidc.user:"));
    if (!chave) throw new Error("Sessão ausente");
    const s = JSON.parse(sessionStorage.getItem(chave)!);
    return { id: s.profile.sub as string, headers: { authorization: `Bearer ${s.access_token}` } };
  });
}
