import { randomUUID } from "node:crypto";
import { cadastrarObra } from "./apoio-obras.ts";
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

test("UC-MAT-01: persiste saldo_resultante na entrada e conserva estoque na transferência fracionária (0,0005)", async ({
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

  // Cadastro completo da obra (endereço e proprietário, UC-OBR-01) pelo helper de Obras.
  const nomeObra = `Obra Materiais ${Date.now()}`;
  await cadastrarObra(page, nomeObra);

  const materialId = randomUUID();
  const depOrigemId = randomUUID();
  const depDestinoId = randomUUID();
  const sufixo = Date.now();

  // Insere o material antes de abrir /materiais para o catálogo inicial já carregá-lo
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

  await page.getByRole("link", { name: "Materiais", exact: true }).click();
  await expect(
    page.getByRole("heading", {
      name: "Materiais e Estoque — Entradas e Transferências",
      level: 1,
    }),
  ).toBeVisible();

  const opcaoObra = page.getByRole("option", { name: new RegExp(nomeObra) });
  await expect(opcaoObra).toHaveCount(1);
  const codigoObra = await opcaoObra.getAttribute("value");
  expect(codigoObra).toBeTruthy();

  const dbObra = conectarBanco();
  await dbObra.connect();
  try {
    // O cadastro pela tela já cria o vínculo ativo do gestor.
    const vinculos = await dbObra.query<{ papel: string }>(
      `SELECT papel FROM vinculo_obra
        WHERE obra_codigo = $1 AND usuario_id = $2
          AND papel = 'Gestor da obra' AND revogado_em IS NULL`,
      [codigoObra, sessao.profile.sub],
    );
    expect(vinculos.rows).toEqual([{ papel: "Gestor da obra" }]);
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
