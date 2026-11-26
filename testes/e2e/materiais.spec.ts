import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { Client } from "pg";

try {
  process.loadEnvFile();
} catch {
  /* Configuração pode vir do ambiente. */
}

async function entrarComo(page: Page, usuario: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.locator("#username").fill(usuario);
  await page.locator("#password").fill("senha-dev");
  await page.locator("#kc-login").click();
  await expect(page.getByRole("button", { name: "Sair" })).toBeVisible();
}

function conectarBanco() {
  return new Client({
    connectionString:
      process.env.DATABASE_URL ?? "postgres://obras:obras@localhost:5432/gestao_obras",
  });
}

test.setTimeout(60000);

test("UC-MAT-01 e UC-MAT-02: persiste saldo_resultante, conserva estoque (0,0005) e exibe saída por atividade", async ({
  page,
}) => {
  await entrarComo(page, "gestor.dev");

  const sessao = await page.evaluate(() => {
    const chave = Object.keys(sessionStorage).find((c) => c.startsWith("oidc.user:"));
    if (!chave) throw new Error("Sessão OIDC ausente.");
    return JSON.parse(sessionStorage.getItem(chave) ?? "{}") as {
      profile: { sub: string };
    };
  });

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

  const materialId = randomUUID();
  const depOrigemId = randomUUID();
  const depDestinoId = randomUUID();
  const sufixo = Date.now();

  const dbMaterial = conectarBanco();
  await dbMaterial.connect();
  try {
    await dbMaterial.query(
      `INSERT INTO material (id, codigo_interno, descricao_padronizada, descricao_normalizada, unidade_estoque, categoria, situacao)
       VALUES ($1, $2, $3, $4, 'KG', 'Cimento e Argamassa', 'Ativa')`,
      [
        materialId,
        `MAT-${sufixo}`,
        `Aditivo Impermeabilizante ${sufixo}`,
        `aditivo impermeabilizante ${sufixo}`,
      ],
    );
  } finally {
    await dbMaterial.end();
  }

  await page.getByRole("link", { name: "Materiais" }).click();
  await expect(
    page.getByRole("heading", { name: "Materiais e Estoque — Movimentações", level: 1 }),
  ).toBeVisible();

  const opcaoObra = page.getByRole("option", { name: new RegExp(nomeObra) });
  await expect(opcaoObra).toHaveCount(1);
  const codigoObra = await opcaoObra.getAttribute("value");
  expect(codigoObra).toBeTruthy();

  const dbObra = conectarBanco();
  await dbObra.connect();
  try {
    await dbObra.query(
      `INSERT INTO vinculo_obra (id, obra_codigo, usuario_id, papel)
       VALUES ($1, $2, $3, 'Gestor da obra')`,
      [randomUUID(), codigoObra, sessao.profile.sub],
    );
    await dbObra.query(
      `INSERT INTO deposito (id, obra_codigo, nome, ativo)
       VALUES ($1, $3, 'Almoxarifado Central', true), ($2, $3, 'Frente Bloco B', true)`,
      [depOrigemId, depDestinoId, codigoObra],
    );
  } finally {
    await dbObra.end();
  }

  await page.getByLabel("Obra", { exact: true }).selectOption(codigoObra!);
  await expect(
    page.getByRole("heading", { name: "Registrar Entrada (T-MAT-3)", level: 2 }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Registrar Saída para Atividade (T-MAT-3)", level: 2 }),
  ).toBeVisible();
  await expect(page.getByLabel("Atividade vinculada")).toBeVisible();

  const resultadoAxe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(resultadoAxe.violations).toEqual([]);

  // 1. Registra entrada de 1,0000 e valida saldo_resultante no PostgreSQL
  await page.getByLabel("Depósito", { exact: true }).selectOption(depOrigemId);
  await page.getByLabel("Material", { exact: true }).selectOption(materialId);
  await page.getByLabel("Quantidade de entrada").fill("1");
  await page.getByRole("button", { name: "Registrar entrada" }).click();
  await expect(page.getByRole("status")).toContainText("Entrada registrada com sucesso.");

  const dbVerificacao = conectarBanco();
  await dbVerificacao.connect();
  try {
    const movEntrada = await dbVerificacao.query<{
      quantidade: string;
      saldo_resultante: string | null;
    }>(
      `SELECT quantidade::text, saldo_resultante::text
         FROM movimentacao_material
        WHERE obra_codigo = $1 AND tipo = 'Entrada'`,
      [codigoObra],
    );
    expect(movEntrada.rows).toEqual([{ quantidade: "1.0000", saldo_resultante: "1.0000" }]);

    // 2. Transfere 0,0005 entre depósitos e confirma o recebimento
    await page.getByLabel("Depósito de origem").selectOption(depOrigemId);
    await page.getByLabel("Depósito de destino").selectOption(depDestinoId);
    await page.getByLabel("Material da transferência").selectOption(materialId);
    await page.getByLabel("Quantidade a transferir").fill("0.0005");
    await page.getByRole("button", { name: "Transferir material" }).click();
    await expect(page.getByRole("status")).toContainText("Transferência enviada.");

    await page.getByRole("button", { name: "Confirmar recebimento" }).click();
    await expect(page.getByRole("status")).toContainText(
      "Recebimento confirmado e saldo efetivado no depósito de destino.",
    );

    const saldos = await dbVerificacao.query<{ deposito_id: string; saldo_fisico: string }>(
      `SELECT deposito_id::text, saldo_fisico::text
         FROM deposito_material
        WHERE material_id = $1`,
      [materialId],
    );
    const porDeposito = new Map(saldos.rows.map((r) => [r.deposito_id, r.saldo_fisico]));
    expect(porDeposito.get(depOrigemId)).toBe("0.9995");
    expect(porDeposito.get(depDestinoId)).toBe("0.0005");
  } finally {
    await dbVerificacao.end();
  }
});
