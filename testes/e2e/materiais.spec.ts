import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { Client } from "pg";
import { PrismaService } from "../../src/servidor/prisma.service.ts";
import { RepositorioMateriaisPrisma } from "../../src/materiais/infra/repositorio-materiais-prisma.ts";
import { PublicadorSaidaOrcamentoLocal } from "../../src/materiais/infra/publicador-saida-orcamento-local.ts";
import { registrarSaidaMaterial } from "../../src/materiais/control/movimentar-materiais.ts";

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

async function obterSessaoOIDC(page: Page) {
  return page.evaluate(() => {
    const chave = Object.keys(sessionStorage).find((c) => c.startsWith("oidc.user:"));
    if (!chave) throw new Error("Sessão OIDC ausente.");
    return JSON.parse(sessionStorage.getItem(chave) ?? "{}") as {
      profile: { sub: string };
      access_token: string;
    };
  });
}

function conectarBanco() {
  return new Client({
    connectionString:
      process.env.DATABASE_URL ?? "postgres://obras:obras@localhost:5432/gestao_obras",
  });
}

test.setTimeout(90000);

test("UC-MAT-01 e UC-MAT-02: fluxo E2E completo de entrada, transferência, saída por atividade (sem e com reserva parcial/total) e persistência após reload", async ({
  page,
}) => {
  await entrarComo(page, "gestor.dev");
  const sessao = await obterSessaoOIDC(page);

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
  const etapaId = randomUUID();
  const atividadeId = randomUUID();
  const reservaId = randomUUID();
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

  const dbSetup = conectarBanco();
  await dbSetup.connect();
  try {
    await dbSetup.query(`DELETE FROM vinculo_obra WHERE obra_codigo = $1 AND usuario_id = $2`, [
      codigoObra,
      sessao.profile.sub,
    ]);
    await dbSetup.query(
      `INSERT INTO vinculo_obra (id, obra_codigo, usuario_id, papel)
       VALUES ($1, $2, $3, 'Gestor da obra')`,
      [randomUUID(), codigoObra, sessao.profile.sub],
    );
    await dbSetup.query(
      `INSERT INTO etapa (id, obra_codigo, codigo, nome, nome_normalizado, ordem, peso, inicio_planejado, termino_planejado)
       VALUES ($1, $2, 'MAT-ETA-001', 'Estrutura', 'estrutura', 1, 1, '2027-01-15', '2027-03-30')`,
      [etapaId, codigoObra],
    );
    await dbSetup.query(
      `INSERT INTO atividade (id, obra_codigo, etapa_id, codigo, nome, inicio_planejado, termino_planejado, peso, prioridade, responsavel_id, progresso)
       VALUES ($1, $2, $3, 'MAT-ATI-0001', 'Concretagem Pilares', '2027-01-15', '2027-02-15', 1, 'Normal', $4, 0)`,
      [atividadeId, codigoObra, etapaId, sessao.profile.sub],
    );
    await dbSetup.query(
      `INSERT INTO sequencia_etapa (obra_codigo, ultimo) VALUES ($1, 1)
       ON CONFLICT (obra_codigo) DO UPDATE SET ultimo = 1`,
      [codigoObra],
    );
    await dbSetup.query(
      `INSERT INTO sequencia_atividade (obra_codigo, ultimo) VALUES ($1, 1)
       ON CONFLICT (obra_codigo) DO UPDATE SET ultimo = 1`,
      [codigoObra],
    );
  } finally {
    await dbSetup.end();
  }

  await page.getByLabel("Obra", { exact: true }).selectOption(codigoObra!);
  await expect(
    page.getByRole("heading", { name: "Registrar Saída para Atividade (T-MAT-3)", level: 2 }),
  ).toBeVisible();

  const resultadoAxe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(resultadoAxe.violations).toEqual([]);

  // 1. Entrada de 10,0000 e transferência fracionária de 0,0005
  await page.getByLabel("Depósito", { exact: true }).selectOption(depOrigemId);
  await page.getByLabel("Material", { exact: true }).selectOption(materialId);
  await page.getByLabel("Quantidade de entrada").fill("10");
  await page.getByRole("button", { name: "Registrar entrada" }).click();
  await expect(page.getByRole("status")).toContainText("Entrada registrada com sucesso.");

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

  // 2. Saída sem reserva vinculada a Atividade (2,5000 -> saldo resultante 7,4995)
  await page.getByLabel("Depósito de saída").selectOption(depOrigemId);
  await page.getByLabel("Material da saída").selectOption(materialId);
  await page.getByLabel("Atividade vinculada").selectOption(atividadeId);
  await page.getByLabel("Quantidade de saída").fill("2.5");
  await page.getByRole("button", { name: "Registrar saída" }).click();
  await expect(page.getByRole("status")).toContainText(
    "Saída registrada. Pendência de apropriação financeira gravada para processamento pelo Orçamento.",
  );

  // Recarrega a página e valida persistência da saída e da pendência financeira no PostgreSQL
  await page.reload();
  await page.getByLabel("Obra", { exact: true }).selectOption(codigoObra!);
  await expect(
    page.getByRole("heading", { name: "Registrar Saída para Atividade (T-MAT-3)", level: 2 }),
  ).toBeVisible();

  const dbVerif = conectarBanco();
  await dbVerif.connect();
  try {
    const saidaSemReserva = await dbVerif.query<{
      id: string;
      quantidade: string;
      saldo_resultante: string;
      responsavel_id: string;
      atividade_id: string;
      reserva_id: string | null;
    }>(
      `SELECT id::text, quantidade::text, saldo_resultante::text, responsavel_id::text, atividade_id::text, reserva_id::text
         FROM movimentacao_material
        WHERE obra_codigo = $1 AND tipo = 'Saida'`,
      [codigoObra],
    );
    expect(saidaSemReserva.rows).toEqual([
      {
        id: expect.any(String),
        quantidade: "2.5000",
        saldo_resultante: "7.4995",
        responsavel_id: sessao.profile.sub,
        atividade_id: atividadeId,
        reserva_id: null,
      },
    ]);

    const pendencias = await dbVerif.query<{
      movimentacao_id: string;
      quantidade: string;
      situacao: string;
      atividade_id: string;
    }>(
      `SELECT movimentacao_id::text, quantidade::text, situacao, atividade_id::text
         FROM pendencia_apropriacao_orcamento
        WHERE obra_codigo = $1`,
      [codigoObra],
    );
    expect(pendencias.rows).toEqual([
      {
        movimentacao_id: saidaSemReserva.rows[0]!.id,
        quantidade: "2.5000",
        situacao: "Pendente",
        atividade_id: atividadeId,
      },
    ]);

    // 3. Cria reserva ativa de 3,0000 e realiza atendimento parcial (1,2500) e total (1,7500)
    await dbVerif.query(
      `INSERT INTO reserva_material (id, obra_codigo, deposito_id, material_id, atividade_id, quantidade_reservada, quantidade_atendida, validade, situacao, responsavel_id)
       VALUES ($1, $2, $3, $4, $5, 3.0000, 0, '2028-12-31', 'Ativa', $6)`,
      [reservaId, codigoObra, depOrigemId, materialId, atividadeId, sessao.profile.sub],
    );
  } finally {
    await dbVerif.end();
  }

  await page.reload();
  await page.getByLabel("Obra", { exact: true }).selectOption(codigoObra!);
  await page.getByLabel("Depósito de saída").selectOption(depOrigemId);
  await page.getByLabel("Material da saída").selectOption(materialId);
  await page.getByLabel("Atividade vinculada").selectOption(atividadeId);
  await page.getByLabel("Reserva vinculada (opcional)").selectOption(reservaId);
  await page.getByLabel("Quantidade de saída").fill("1.25");
  await page.getByRole("button", { name: "Registrar saída" }).click();
  await expect(page.getByRole("status")).toContainText("Saída registrada.");

  const dbReserva = conectarBanco();
  await dbReserva.connect();
  try {
    const resParcial = await dbReserva.query<{
      quantidade_atendida: string;
      situacao: string;
    }>(`SELECT quantidade_atendida::text, situacao FROM reserva_material WHERE id = $1`, [
      reservaId,
    ]);
    expect(resParcial.rows).toEqual([
      { quantidade_atendida: "1.2500", situacao: "Parcialmente atendida" },
    ]);
  } finally {
    await dbReserva.end();
  }

  // Atendimento total do saldo remanescente (1,7500)
  await page.getByLabel("Depósito de saída").selectOption(depOrigemId);
  await page.getByLabel("Material da saída").selectOption(materialId);
  await page.getByLabel("Atividade vinculada").selectOption(atividadeId);
  await page.getByLabel("Reserva vinculada (opcional)").selectOption(reservaId);
  await page.getByLabel("Quantidade de saída").fill("1.75");
  await page.getByRole("button", { name: "Registrar saída" }).click();
  await expect(page.getByRole("status")).toContainText("Saída registrada.");

  const dbFinal = conectarBanco();
  await dbFinal.connect();
  try {
    const resTotal = await dbFinal.query<{
      quantidade_atendida: string;
      situacao: string;
    }>(`SELECT quantidade_atendida::text, situacao FROM reserva_material WHERE id = $1`, [
      reservaId,
    ]);
    expect(resTotal.rows).toEqual([{ quantidade_atendida: "3.0000", situacao: "Atendida" }]);

    const saldoFinal = await dbFinal.query<{ saldo_fisico: string }>(
      `SELECT saldo_fisico::text FROM deposito_material WHERE deposito_id = $1 AND material_id = $2`,
      [depOrigemId, materialId],
    );
    expect(saldoFinal.rows[0]?.saldo_fisico).toBe("4.4995");
  } finally {
    await dbFinal.end();
  }
});

test("UC-MAT-02 e RNF-MAT-01: regressões de excesso, vínculo, rollback financeiro e concorrência no PostgreSQL real", async ({
  page,
}) => {
  await entrarComo(page, "gestor.dev");
  const sessao = await obterSessaoOIDC(page);
  const headers = { authorization: `Bearer ${sessao.access_token}` };

  const codigoObra = `MT-C-${Date.now().toString().slice(-8)}`;
  const codigoObraSemVinculo = `MT-S-${Date.now().toString().slice(-8)}`;
  const materialId = randomUUID();
  const depositoId = randomUUID();
  const etapaId = randomUUID();
  const atividadeId = randomUUID();
  const reservaId = randomUUID();
  const sufixo = Date.now();

  const db = conectarBanco();
  await db.connect();
  try {
    await db.query("BEGIN");
    await db.query(
      `INSERT INTO obra (codigo, nome, tipo, cidade, uf, inicio_previsto, termino_previsto)
       VALUES ($1, $2, 'residencial', 'Aracaju', 'SE', '2027-01-01', '2027-12-31'),
              ($3, $4, 'residencial', 'Aracaju', 'SE', '2027-01-01', '2027-12-31')`,
      [
        codigoObra,
        `Concorrência ${codigoObra}`,
        codigoObraSemVinculo,
        `Sem vínculo ${codigoObraSemVinculo}`,
      ],
    );
    await db.query(
      `INSERT INTO vinculo_obra (id, obra_codigo, usuario_id, papel)
       VALUES ($1, $2, $3, 'Gestor da obra')`,
      [randomUUID(), codigoObra, sessao.profile.sub],
    );
    await db.query(
      `INSERT INTO material (id, codigo_interno, descricao_padronizada, descricao_normalizada, unidade_estoque, categoria, situacao)
       VALUES ($1, $2, $3, $4, 'UN', 'Geral', 'Ativa')`,
      [
        materialId,
        `CONC-${sufixo}`,
        `Material Concorrência ${sufixo}`,
        `material concorrencia ${sufixo}`,
      ],
    );
    await db.query(
      `INSERT INTO deposito (id, obra_codigo, nome, ativo)
       VALUES ($1, $2, 'Depósito Único', true)`,
      [depositoId, codigoObra],
    );
    await db.query(
      `INSERT INTO deposito_material (deposito_id, material_id, saldo_fisico, atualizado_em)
       VALUES ($1, $2, 8.0000, NOW())`,
      [depositoId, materialId],
    );
    await db.query(
      `INSERT INTO etapa (id, obra_codigo, codigo, nome, nome_normalizado, ordem, peso, inicio_planejado, termino_planejado)
       VALUES ($1, $2, 'CON-ETA-001', 'Etapa Concorrência', 'etapa concorrencia', 1, 1, '2027-01-05', '2027-06-30')`,
      [etapaId, codigoObra],
    );
    await db.query(
      `INSERT INTO atividade (id, obra_codigo, etapa_id, codigo, nome, inicio_planejado, termino_planejado, peso, prioridade, responsavel_id, progresso)
       VALUES ($1, $2, $3, 'CON-ATI-0001', 'Atividade Concorrência', '2027-01-05', '2027-03-30', 1, 'Normal', $4, 0)`,
      [atividadeId, codigoObra, etapaId, sessao.profile.sub],
    );
    await db.query(
      `INSERT INTO reserva_material (id, obra_codigo, deposito_id, material_id, atividade_id, quantidade_reservada, quantidade_atendida, validade, situacao, responsavel_id)
       VALUES ($1, $2, $3, $4, $5, 3.0000, 0, '2028-12-31', 'Ativa', $6)`,
      [reservaId, codigoObra, depositoId, materialId, atividadeId, sessao.profile.sub],
    );
    await db.query("COMMIT");
  } catch (e) {
    await db.query("ROLLBACK");
    throw e;
  } finally {
    await db.end();
  }

  // 1. Sem vínculo na obra -> 403 Forbidden
  const respSemVinculo = await page.request.post("http://127.0.0.1:3000/api/materiais/saidas", {
    headers,
    data: {
      obraCodigo: codigoObraSemVinculo,
      depositoId,
      materialId,
      atividadeId,
      quantidade: 1,
    },
  });
  expect(respSemVinculo.status()).toBe(403);

  // 2. Excesso sem reserva (saldo disponível = 8 - 3 reservadas = 5) -> 409 Conflict
  const respExcessoSaldo = await page.request.post("http://127.0.0.1:3000/api/materiais/saidas", {
    headers,
    data: {
      obraCodigo: codigoObra,
      depositoId,
      materialId,
      atividadeId,
      quantidade: 5.0001,
    },
  });
  expect(respExcessoSaldo.status()).toBe(409);

  // 3. Excesso na reserva (reservado = 3) -> 409 Conflict
  const respExcessoReserva = await page.request.post("http://127.0.0.1:3000/api/materiais/saidas", {
    headers,
    data: {
      obraCodigo: codigoObra,
      depositoId,
      materialId,
      atividadeId,
      reservaId,
      quantidade: 3.0001,
    },
  });
  expect(respExcessoReserva.status()).toBe(409);

  // 4. Concorrência na reserva: 4 requisições simultâneas de 1,5000 para reserva de 3,0000
  const respostasReserva = await Promise.all(
    Array.from({ length: 4 }, () =>
      page.request.post("http://127.0.0.1:3000/api/materiais/saidas", {
        headers,
        data: {
          obraCodigo: codigoObra,
          depositoId,
          materialId,
          atividadeId,
          reservaId,
          quantidade: 1.5,
        },
      }),
    ),
  );
  const statusReserva = respostasReserva.map((r) => r.status()).sort();
  expect(statusReserva).toEqual([201, 201, 409, 409]);

  // 5. Concorrência sem reserva: saldo restante = 5,0000; 5 requisições simultâneas de 2,0000
  const respostasSemReserva = await Promise.all(
    Array.from({ length: 5 }, () =>
      page.request.post("http://127.0.0.1:3000/api/materiais/saidas", {
        headers,
        data: {
          obraCodigo: codigoObra,
          depositoId,
          materialId,
          atividadeId,
          quantidade: 2,
        },
      }),
    ),
  );
  const statusSemReserva = respostasSemReserva.map((r) => r.status()).sort();
  expect(statusSemReserva).toEqual([201, 201, 409, 409, 409]);

  // 6. Falha financeira real no PostgreSQL -> rollback atômico (estoque e pendência intactos)
  const prismaService = new PrismaService();
  try {
    const repo = new RepositorioMateriaisPrisma(prismaService);
    const resFalha = await registrarSaidaMaterial(
      repo,
      {
        consultarContexto: async () => ({
          codigo: codigoObra,
          nome: `Concorrência ${codigoObra}`,
          inicioPrevisto: "2027-01-01",
          terminoPrevisto: "2027-12-31",
          situacao: "Em execução",
          usuario: {
            id: sessao.profile.sub,
            ativo: true,
            administrador: false,
            gestor: true,
          },
          papeis: ["Gestor da obra"],
        }),
        listarContextos: async () => [],
      },
      {
        consultarPlano: async () => ({
          tipo: "PlanoDisponibilizado",
          plano: { atividades: [{ id: atividadeId }] } as unknown as never,
        }),
        consultarIndicadores: async () => ({
          tipo: "IndicadoresDisponibilizados",
          progressoGeral: 0,
          atividadesAtrasadas: 0,
        }),
        consultarReferenciasEap: async () => ({}) as never,
      },
      {
        publicarSaida: async () => {
          throw new Error("Falha simulada na etapa financeira");
        },
      },
      {
        id: sessao.profile.sub,
        nome: "Gabriel Gestor",
        email: null,
        perfis: ["gestor"],
      },
      {
        obraCodigo: codigoObra,
        depositoId,
        materialId,
        atividadeId,
        quantidade: 1,
      },
    );
    expect(resFalha).toEqual({ tipo: "FalhaAoGravar" });

    // Verifica que o reprocessador em nova instância enxerga exatamente as 4 pendências válidas no PostgreSQL
    const publicadorNovaInstancia = new PublicadorSaidaOrcamentoLocal(prismaService);
    const pendentesBanco = await publicadorNovaInstancia.listarPendencias(codigoObra);
    expect(pendentesBanco).toHaveLength(4);
  } finally {
    await prismaService.onModuleDestroy();
  }

  const dbCheck = conectarBanco();
  await dbCheck.connect();
  try {
    const saldo = await dbCheck.query<{ saldo_fisico: string }>(
      `SELECT saldo_fisico::text FROM deposito_material WHERE deposito_id = $1 AND material_id = $2`,
      [depositoId, materialId],
    );
    expect(saldo.rows[0]?.saldo_fisico).toBe("1.0000");

    const reserva = await dbCheck.query<{ quantidade_atendida: string; situacao: string }>(
      `SELECT quantidade_atendida::text, situacao FROM reserva_material WHERE id = $1`,
      [reservaId],
    );
    expect(reserva.rows[0]).toEqual({ quantidade_atendida: "3.0000", situacao: "Atendida" });

    const movs = await dbCheck.query<{ count: string }>(
      `SELECT COUNT(*)::text FROM movimentacao_material WHERE obra_codigo = $1 AND tipo = 'Saida'`,
      [codigoObra],
    );
    expect(movs.rows[0]?.count).toBe("4");
  } finally {
    await dbCheck.end();
  }
});
