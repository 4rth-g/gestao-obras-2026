import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { randomUUID } from "node:crypto";
import { Client } from "pg";

// O ensaio cria somente dados fictícios. Usa o login Keycloak real.
try {
  process.loadEnvFile();
} catch {
  /* Ambiente pode fornecer as variáveis diretamente. */
}

test("UC-PEX-01: cadastra Atividade com vínculo real e consulta após recarregar", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.locator("#username").fill("admin.dev");
  await page.locator("#password").fill("senha-dev");
  await page.locator("#kc-login").click();
  await expect(page.getByRole("button", { name: "Sair" })).toBeVisible();
  const usuarioId = await page.evaluate(() => {
    const chave = Object.keys(sessionStorage).find((item) => item.startsWith("oidc.user:"));
    if (!chave) throw new Error("Sessão OIDC não encontrada.");
    return (JSON.parse(sessionStorage.getItem(chave) ?? "{}") as { profile: { sub: string } })
      .profile.sub;
  });
  expect(usuarioId).toMatch(/^[0-9a-f-]{36}$/i);
  const codigo = `AT-${Date.now()}`;
  const etapaId = randomUUID();
  const banco = new Client({
    connectionString:
      process.env.DATABASE_URL ?? "postgres://obras:obras@localhost:5432/gestao_obras",
  });
  await banco.connect();
  try {
    await banco.query("BEGIN");
    await banco.query(
      "INSERT INTO obra(codigo,nome,tipo,cidade,uf,inicio_previsto,termino_previsto) VALUES ($1,$2,'residencial','Aracaju','SE','2027-01-01','2027-12-31')",
      [codigo, `Atividades E2E ${codigo}`],
    );
    await banco.query(
      "INSERT INTO etapa(id,obra_codigo,codigo,nome,nome_normalizado,ordem,peso,inicio_planejado,termino_planejado) VALUES ($1,$2,'PEX-ETA-001','Fundação','fundacao',1,1,'2027-01-04','2027-02-26')",
      [etapaId, codigo],
    );
    await banco.query(
      "INSERT INTO vinculo_obra(id,obra_codigo,usuario_id,papel) VALUES ($1,$2,$3,'Integrante da equipe')",
      [randomUUID(), codigo, usuarioId],
    );
    await banco.query("INSERT INTO sequencia_etapa(obra_codigo,ultimo) VALUES ($1,1)", [codigo]);
    await banco.query("COMMIT");
  } catch (erro) {
    await banco.query("ROLLBACK");
    throw erro;
  } finally {
    await banco.end();
  }
  await page.getByRole("link", { name: "Planejamento", exact: true }).click();
  await expect(
    page.getByRole("option", { name: `${codigo} — Atividades E2E ${codigo}`, exact: true }),
  ).toHaveCount(1);
  await page.getByLabel("Obra", { exact: true }).selectOption(codigo);
  await expect(page).toHaveURL(new RegExp(`obra=${codigo}(?:&|$)`));
  // A troca de Obra recria o formulário; a Etapa exclusiva confirma o contexto novo.
  await page.getByLabel("Etapa da atividade", { exact: true }).selectOption(etapaId);
  await page.getByLabel("Nome da atividade", { exact: true }).fill("Escavação E2E");
  await page.getByLabel("Responsável pela atividade", { exact: true }).selectOption(usuarioId);
  await page.getByLabel("Início planejado da atividade", { exact: true }).fill("2027-01-09");
  await page.getByLabel("Término planejado da atividade", { exact: true }).fill("2027-01-10");
  await page.getByRole("button", { name: "Cadastrar atividade", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "pelo menos um dia útil" })).toBeVisible();
  await expect(page.getByLabel("Nome da atividade", { exact: true })).toHaveValue("Escavação E2E");
  await page.getByLabel("Início planejado da atividade", { exact: true }).fill("2027-01-04");
  await page.getByLabel("Término planejado da atividade", { exact: true }).fill("2027-01-08");
  await page.getByRole("button", { name: "Cadastrar atividade", exact: true }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Atividade PEX-ATI-0001 cadastrada." }),
  ).toBeVisible();
  await page.reload();
  await page.getByLabel("Obra", { exact: true }).selectOption(codigo);
  await expect(
    page.getByRole("listitem").filter({ hasText: "PEX-ATI-0001 — Escavação E2E" }),
  ).toBeVisible();
  expect(
    (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze()).violations,
  ).toEqual([]);
});
