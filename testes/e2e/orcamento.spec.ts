import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { Client } from "pg";

try {
  process.loadEnvFile();
} catch {
  /* Ambiente pode fornecer as variáveis diretamente. */
}

test("UC-ORC-01: cadastra orçamento v1 com EAP, registra revisão v2 e consulta após recarregar", async ({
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

  const codigoObra = `ORC-${Date.now()}`;
  const nomeObra = `Obra Orçamento E2E ${codigoObra}`;
  const rotuloOpcao = `${codigoObra} — ${nomeObra} (Aracaju/SE)`;
  const etapaId = randomUUID();
  const atividadeId = randomUUID();

  const banco = new Client({
    connectionString:
      process.env.DATABASE_URL ?? "postgres://obras:obras@localhost:5432/gestao_obras",
  });

  await banco.connect();
  try {
    await banco.query("BEGIN");
    await banco.query(
      "INSERT INTO obra(codigo,nome,tipo,cidade,uf,inicio_previsto,termino_previsto) VALUES ($1,$2,'residencial','Aracaju','SE','2027-01-01','2027-12-31')",
      [codigoObra, nomeObra],
    );
    await banco.query(
      "INSERT INTO vinculo_obra(id,obra_codigo,usuario_id,papel) VALUES ($1,$2,$3,'Gestor da obra')",
      [randomUUID(), codigoObra, usuarioId],
    );
    await banco.query(
      "INSERT INTO etapa(id,obra_codigo,codigo,nome,nome_normalizado,ordem,peso,inicio_planejado,termino_planejado) VALUES ($1,$2,'PEX-ETA-0001','Fundações','fundacoes',1,100,'2027-01-10','2027-03-30')",
      [etapaId, codigoObra],
    );
    await banco.query(
      "INSERT INTO atividade(id,obra_codigo,etapa_id,codigo,nome,inicio_planejado,termino_planejado,peso,prioridade,responsavel_id) VALUES ($1,$2,$3,'PEX-ATI-0001','Concretagem de sapatas','2027-01-15','2027-02-20',100,'Alta',$4)",
      [atividadeId, codigoObra, etapaId, usuarioId],
    );
    await banco.query("COMMIT");
  } catch (erro) {
    await banco.query("ROLLBACK");
    throw erro;
  } finally {
    await banco.end();
  }

  await page.getByRole("link", { name: "Orçamento", exact: true }).click();
  await expect(page.getByRole("option", { name: rotuloOpcao, exact: true })).toHaveCount(1, {
    timeout: 15_000,
  });
  await page.getByRole("combobox", { name: "Obra", exact: true }).selectOption(codigoObra);
  await page.getByRole("button", { name: "Cadastrar orçamento inicial (v1)" }).click();

  await page.getByLabel("Etapa (opcional)").first().selectOption(etapaId);
  await page.getByLabel("Atividade (opcional)").first().selectOption(atividadeId);
  await page.getByLabel("Valor previsto (R$)").first().fill("1500,00");
  await page.getByRole("button", { name: "Salvar orçamento v1" }).click();
  await expect(page.getByRole("status").filter({ hasText: "-v1 cadastrado." })).toBeVisible();

  await page.getByRole("button", { name: "Registrar nova revisão (v2)" }).click();
  await page
    .getByLabel("Justificativa da revisão (obrigatória)")
    .fill("Ajuste de previsão de materiais na revisão E2E");
  await page.getByLabel("Valor previsto (R$)").first().fill("1850,00");
  await page.getByRole("button", { name: "Registrar revisão" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "-v2 registrada com sucesso." }),
  ).toBeVisible();

  await page.reload();
  await expect(page.getByRole("option", { name: rotuloOpcao, exact: true })).toHaveCount(1, {
    timeout: 15_000,
  });
  await page.getByRole("combobox", { name: "Obra", exact: true }).selectOption(codigoObra);
  await expect(page.getByRole("heading", { name: /Versão vigente \(.*-v2\)/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: /Histórico de versões/ })).toBeVisible();
  await expect(
    page.getByText("PEX-ETA-0001 › PEX-ATI-0001 — Concretagem de sapatas"),
  ).toBeVisible();

  expect(
    (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze()).violations,
  ).toEqual([]);
});

test("UC-ORC-02: consulta livro-razão T-ORC-3, registra estorno parcial e valida WCAG", async ({
  page,
  request,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.locator("#username").fill("padrao.dev");
  await page.locator("#password").fill("senha-dev");
  await page.locator("#kc-login").click();
  await expect(page.getByRole("button", { name: "Sair" })).toBeVisible();

  const usuarioId = await page.evaluate(() => {
    const chave = Object.keys(sessionStorage).find((item) => item.startsWith("oidc.user:"));
    if (!chave) throw new Error("Sessão OIDC não encontrada.");
    return (JSON.parse(sessionStorage.getItem(chave) ?? "{}") as { profile: { sub: string } })
      .profile.sub;
  });

  const codigoObra = `EST-${Date.now()}`;
  const nomeObra = `Obra Estorno E2E ${codigoObra}`;
  const rotuloOpcao = `${codigoObra} — ${nomeObra} (Aracaju/SE)`;
  const custoId = randomUUID();
  const codigoCusto = `CST-2026-${String(Math.floor(100000 + Math.random() * 899999))}`;

  const banco = new Client({
    connectionString:
      process.env.DATABASE_URL ?? "postgres://obras:obras@localhost:5432/gestao_obras",
  });

  await banco.connect();
  try {
    await banco.query("BEGIN");
    await banco.query(
      "INSERT INTO obra(codigo,nome,tipo,cidade,uf,inicio_previsto,termino_previsto) VALUES ($1,$2,'residencial','Aracaju','SE','2027-01-01','2027-12-31')",
      [codigoObra, nomeObra],
    );
    await banco.query(
      "INSERT INTO vinculo_obra(id,obra_codigo,usuario_id,papel) VALUES ($1,$2,$3,'Responsável financeiro')",
      [randomUUID(), codigoObra, usuarioId],
    );
    await banco.query(
      `INSERT INTO custo(id,codigo,obra_codigo,categoria,data_fato,origem,chave,situacao,valor,autor_id)
       VALUES ($1,$2,$3,'Materiais','2026-11-25','COM',$4,'Realizado',1000.00,$5)`,
      [custoId, codigoCusto, codigoObra, `REC-E2E-${randomUUID()}`, usuarioId],
    );
    await banco.query("COMMIT");
  } catch (erro) {
    await banco.query("ROLLBACK");
    throw erro;
  } finally {
    await banco.end();
  }

  await page.goto("/orcamento");
  await page.getByLabel("Obra").selectOption({ label: rotuloOpcao });

  await expect(
    page.getByRole("heading", { name: "Livro-razão de custos (T-ORC-3)" }),
  ).toBeVisible();

  const linhaCusto = page.getByRole("row", { name: new RegExp(codigoCusto) });
  await expect(linhaCusto).toBeVisible();
  await expect(linhaCusto).toContainText("R$ 1.000,00");

  // Registra estorno parcial de R$ 400,00
  await linhaCusto.getByRole("button", { name: "Estornar" }).click();

  const formEstorno = page.getByRole("form", { name: "Formulário de estorno de custo" });
  await expect(formEstorno).toBeVisible();
  await formEstorno.getByLabel("Valor a estornar (R$)").fill("400,00");
  await formEstorno
    .getByLabel("Justificativa do estorno")
    .fill("Devolução parcial de lote avariado na obra");
  await formEstorno.getByRole("button", { name: "Confirmar estorno" }).click();

  await expect(page.getByRole("status")).toContainText("registrado com sucesso.");
  await expect(linhaCusto).toContainText("R$ 600,00");

  // Auditoria WCAG 2.1 A/AA na tela com T-ORC-3 ativo
  const acessibilidade = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(acessibilidade.violations).toEqual([]);

  // Endpoint HTTP bloqueia requisição sem autenticação
  const respostaNaoAutenticada = await request.post(
    `/api/obras/${codigoObra}/custos/${custoId}/estornos`,
    { data: { valorCentavos: 10000, justificativa: "Sem autenticação" } },
  );
  expect([401, 403]).toContain(respostaNaoAutenticada.status());
});

test("UC-ORC-03: consulta panorama financeiro T-ORC-4, exibe alertas de desvio e valida WCAG", async ({
  page,
  request,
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

  const codigoObra = `PAN-${Date.now()}`;
  const nomeObra = `Obra Panorama E2E ${codigoObra}`;
  const rotuloOpcao = `${codigoObra} — ${nomeObra} (Aracaju/SE)`;
  const codigoCusto = `CST-2026-${String(Math.floor(100000 + Math.random() * 899999))}`;

  const banco = new Client({
    connectionString:
      process.env.DATABASE_URL ?? "postgres://obras:obras@localhost:5432/gestao_obras",
  });

  await banco.connect();
  try {
    await banco.query("BEGIN");
    await banco.query(
      "INSERT INTO obra(codigo,nome,tipo,cidade,uf,inicio_previsto,termino_previsto) VALUES ($1,$2,'residencial','Aracaju','SE','2027-01-01','2027-12-31')",
      [codigoObra, nomeObra],
    );
    await banco.query(
      "INSERT INTO vinculo_obra(id,obra_codigo,usuario_id,papel) VALUES ($1,$2,$3,'Gestor da obra')",
      [randomUUID(), codigoObra, usuarioId],
    );
    await banco.query(
      `INSERT INTO custo(id,codigo,obra_codigo,categoria,data_fato,origem,chave,situacao,valor,autor_id)
       VALUES ($1,$2,$3,'Materiais','2026-11-25','COM',$4,'Realizado',1200.00,$5)`,
      [randomUUID(), codigoCusto, codigoObra, `REC-PAN-${randomUUID()}`, usuarioId],
    );
    await banco.query("COMMIT");
  } catch (erro) {
    await banco.query("ROLLBACK");
    throw erro;
  } finally {
    await banco.end();
  }

  await page.goto("/orcamento");
  await page.getByLabel("Obra").selectOption({ label: rotuloOpcao });

  // Cadastra orçamento v1 de R$ 800,00 para provocar desvio de R$ 400,00 frente ao realizado de R$ 1.200,00
  await page.getByRole("button", { name: "Cadastrar orçamento inicial (v1)" }).click();
  await page.getByLabel("Valor previsto (R$)").first().fill("800,00");
  await page.getByRole("button", { name: "Salvar orçamento v1" }).click();
  await expect(page.getByRole("status").filter({ hasText: "-v1 cadastrado." })).toBeVisible();

  const secaoPanorama = page.getByRole("region", { name: "Panorama financeiro (T-ORC-4)" });
  await expect(secaoPanorama).toBeVisible();
  await expect(secaoPanorama).toContainText("R$ 800,00");
  await expect(secaoPanorama).toContainText("R$ 1.200,00");
  await expect(secaoPanorama).toContainText("Em desvio");
  await expect(
    secaoPanorama.getByRole("heading", { name: /Alertas de desvio financeiro/ }),
  ).toBeVisible();

  // Auditoria WCAG 2.1 A/AA com T-ORC-4 renderizado
  const acessibilidade = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(acessibilidade.violations).toEqual([]);

  // Endpoint HTTP bloqueia requisição sem autenticação
  const respostaNaoAutenticada = await request.get(`/api/obras/${codigoObra}/panorama-financeiro`);
  expect([401, 403]).toContain(respostaNaoAutenticada.status());
});
