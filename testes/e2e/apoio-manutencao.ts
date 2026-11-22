import { expect, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
try {
  process.loadEnvFile();
} catch {
  /* Configuração pode vir do ambiente. */
}
export function bancoManutencao() {
  return new Client({
    connectionString:
      process.env.DATABASE_URL ?? "postgres://obras:obras@localhost:5432/gestao_obras",
  });
}
export async function prepararManutencao(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.locator("#username").fill("admin.dev");
  await page.locator("#password").fill("senha-dev");
  await page.locator("#kc-login").click();
  await expect(page.getByRole("button", { name: "Sair" })).toBeVisible();
  const sessao = await page.evaluate(() => {
    const chave = Object.keys(sessionStorage).find((c) => c.startsWith("oidc.user:"));
    if (!chave) throw new Error("Sessão OIDC ausente.");
    return JSON.parse(sessionStorage.getItem(chave) ?? "{}") as {
      profile: { sub: string };
      access_token: string;
    };
  });
  const obra = `MT-${Date.now()}`;
  const etapa = randomUUID(),
    vazia = randomUUID(),
    referenciada = randomUUID(),
    atividade = randomUUID();
  const banco = bancoManutencao();
  await banco.connect();
  try {
    await banco.query("BEGIN");
    await banco.query(
      "INSERT INTO obra(codigo,nome,tipo,cidade,uf,inicio_previsto,termino_previsto) VALUES ($1,$2,'residencial','Aracaju','SE','2027-01-01','2027-12-31')",
      [obra, `Manutenção E2E ${obra}`],
    );
    for (const [id, codigo, nome, ordem] of [
      [etapa, "PEX-ETA-001", "Fundação", 1],
      [vazia, "PEX-ETA-002", "Etapa vazia", 2],
      [referenciada, "PEX-ETA-003", "Etapa referenciada", 3],
    ] as const)
      await banco.query(
        "INSERT INTO etapa(id,obra_codigo,codigo,nome,nome_normalizado,ordem,peso,inicio_planejado,termino_planejado) VALUES ($1,$2,$3,$4,$5,$6,1,'2027-01-04','2027-02-26')",
        [id, obra, codigo, nome, nome.toLowerCase(), ordem],
      );
    await banco.query(
      "INSERT INTO vinculo_obra(id,obra_codigo,usuario_id,papel) VALUES ($1,$2,$3,'Integrante da equipe')",
      [randomUUID(), obra, sessao.profile.sub],
    );
    await banco.query(
      "INSERT INTO atividade(id,obra_codigo,etapa_id,codigo,nome,inicio_planejado,termino_planejado,peso,prioridade,responsavel_id,progresso,inicio_real) VALUES ($1,$2,$3,'PEX-ATI-0001','Escavação','2027-01-04','2027-01-08',1,'Normal',$4,40,'2027-01-04')",
      [atividade, obra, etapa, sessao.profile.sub],
    );
    await banco.query(
      "INSERT INTO referencia_etapa(obra_codigo,etapa_id,origem,chave) VALUES ($1,$2,'LinhaBase','linha-base-ficticia-e2e')",
      [obra, referenciada],
    );
    await banco.query("INSERT INTO sequencia_etapa(obra_codigo,ultimo) VALUES ($1,3)", [obra]);
    await banco.query("INSERT INTO sequencia_atividade(obra_codigo,ultimo) VALUES ($1,1)", [obra]);
    await banco.query("COMMIT");
  } catch (erro) {
    await banco.query("ROLLBACK");
    throw erro;
  } finally {
    await banco.end();
  }
  await page.getByRole("link", { name: "Planejamento", exact: true }).click();
  await expect(
    page.getByRole("option", { name: `${obra} — Manutenção E2E ${obra}`, exact: true }),
  ).toHaveCount(1);
  await page.getByLabel("Obra", { exact: true }).selectOption(obra);
  await expect(
    page.getByRole("listitem").filter({ hasText: "PEX-ATI-0001 — Escavação" }),
  ).toBeVisible();
  return {
    obra,
    etapa,
    vazia,
    referenciada,
    atividade,
    usuarioId: sessao.profile.sub,
    token: sessao.access_token,
  };
}
