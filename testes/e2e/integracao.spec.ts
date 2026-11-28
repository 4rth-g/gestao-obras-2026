import { test, expect, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { prepararManutencao, bancoManutencao } from "./apoio-manutencao.ts";
test.setTimeout(60000);
const raiz = "http://127.0.0.1:3000/api/planejamento/obras";
function porta<T = Record<string, unknown>>(dados: unknown): T {
  return JSON.parse(
    execFileSync(
      process.execPath,
      ["--env-file-if-exists=.env", "testes/e2e/apoio-integracao.mjs"],
      { input: JSON.stringify(dados), encoding: "utf8", timeout: 30000 },
    ),
  ) as T;
}
type Consultas = {
  plano: { tipo: string; plano?: { codigoObra: string } };
  indicadores: { tipo: string };
};

function usuario(f: { usuarioId: string }) {
  return {
    id: f.usuarioId,
    nome: "Administrador de teste",
    email: null,
    perfis: ["administrador"],
  };
}
function andamento(f: { obra: string; atividade: string }) {
  return {
    tipo: "AndamentoRegistrado",
    obra: f.obra,
    atividadeId: f.atividade,
    chaveOrigem: `AND-${f.obra}`,
    progresso: { versao: 1, novoProgresso: 50, dataReferencia: "2027-01-04" },
  };
}
async function abrir(page: Page, obra: string) {
  await page.getByRole("link", { name: "Execução", exact: true }).click();
  await page.getByLabel("Obra da execução", { exact: true }).selectOption(obra);
  await expect(page.getByRole("region", { name: "Impedimentos", exact: true })).toBeVisible();
}
test("Porta interna: aplica efeitos, devolve resultado anterior e exibe impedimentos sem fontes fictícias", async ({
  page,
}) => {
  const f = await prepararManutencao(page),
    u = usuario(f),
    e = andamento(f);
  const resultados = porta<{ tipo: string }[]>({
    modo: "lote",
    usuario: u,
    eventos: [
      e,
      ...["OcorrenciaPrazo", "MedicaoReprovada"].map((tipo, i) => ({
        tipo,
        obra: f.obra,
        atividadeId: f.atividade,
        chaveOrigem: `CTL-${i}-${f.obra}`,
        descricao: i
          ? "Medição reprovada por execução incompleta"
          : "Chuva compromete prazo da escavação",
        inicio: "2027-01-04",
        termino: "2027-01-08",
      })),
    ],
  });
  expect(resultados.map((r) => r.tipo)).toEqual([
    "AndamentoRecebido",
    "ImpedimentoRecebido",
    "ImpedimentoRecebido",
  ]);
  expect(porta({ usuario: u, evento: e })).toEqual(resultados[0]);
  const headers = { authorization: `Bearer ${f.token}` };
  expect(
    (
      await page.request.post(`${raiz}/${f.obra}/atividades/${f.atividade}/progresso`, {
        headers,
        data: { versao: 2, novoProgresso: 70, dataReferencia: "2027-01-05" },
      })
    ).status(),
  ).toBe(201);
  expect(porta({ usuario: u, evento: e })).toEqual(resultados[0]);
  expect(
    porta({
      usuario: u,
      evento: { ...e, progresso: { ...e.progresso, novoProgresso: 60 } },
      aceitarErro: true,
    }),
  ).toMatchObject({ tipo: "ChaveReutilizada" });
  await abrir(page, f.obra);
  const painel = page.getByRole("region", { name: "Impedimentos", exact: true });
  await expect(
    painel.getByText("Chuva compromete prazo da escavação", { exact: true }),
  ).toBeVisible();
  await expect(
    painel.getByText("Medição reprovada por execução incompleta", { exact: true }),
  ).toBeVisible();
  await expect(painel.getByRole("status").filter({ hasText: "Consulta indisponível" })).toHaveCount(
    0,
  );
  await expect(
    painel.getByText("Nenhum impedimento informado pela fonte nesta consulta.", { exact: true }),
  ).toHaveCount(3);
  const b = bancoManutencao();
  await b.connect();
  try {
    expect(
      (await b.query("SELECT * FROM evento_controle_planejamento WHERE obra_codigo=$1", [f.obra]))
        .rowCount,
    ).toBe(3);
    expect(
      (await b.query("SELECT * FROM impedimento_controle WHERE obra_codigo=$1", [f.obra])).rowCount,
    ).toBe(2);
    expect(
      (
        await b.query(
          "SELECT progresso::text,inicio_planejado::text,termino_planejado::text FROM atividade WHERE id=$1",
          [f.atividade],
        )
      ).rows[0],
    ).toEqual({
      progresso: "70.00",
      inicio_planejado: "2027-01-04",
      termino_planejado: "2027-01-08",
    });
  } finally {
    await b.end();
  }
  expect(
    (await page.request.post(`${raiz}/${f.obra}/eventos-controle`, { headers, data: e })).status(),
  ).toBe(404);
  expect(
    (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze()).violations,
  ).toEqual([]);
  await page.getByRole("link", { name: "Linhas de base", exact: true }).click();
  await page.getByLabel("Obra das linhas de base", { exact: true }).selectOption(f.obra);
  await page.getByRole("button", { name: "Validar plano", exact: true }).click();
  await page
    .getByLabel("Nome da linha de base", { exact: true })
    .fill("Aprovação com impedimentos visíveis");
  await page.getByRole("button", { name: "Aprovar linha de base", exact: true }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Linha de base 1 aprovada." }),
  ).toBeVisible();
});
test("Falha da origem desfaz recebimento; chamada fora de transação é recusada", async ({
  page,
}) => {
  const f = await prepararManutencao(page),
    u = usuario(f),
    e = andamento(f);
  expect(porta({ modo: "rollback", usuario: u, evento: e })).toEqual({ rollback: true });
  expect(porta({ modo: "fora", usuario: u, evento: e, aceitarErro: true }).erro).toContain(
    "transação de origem ativa",
  );
  const b = bancoManutencao();
  await b.connect();
  try {
    expect((await b.query("SELECT nome FROM obra WHERE codigo=$1", [f.obra])).rows[0].nome).toBe(
      `Manutenção E2E ${f.obra}`,
    );
    expect(
      (await b.query("SELECT progresso::text,versao FROM atividade WHERE id=$1", [f.atividade]))
        .rows[0],
    ).toEqual({ progresso: "40.00", versao: 1 });
    for (const tabela of [
      "evento_controle_planejamento",
      "atualizacao_progresso",
      "historico_plano",
    ]) {
      expect(
        (await b.query(`SELECT * FROM ${tabela} WHERE obra_codigo=$1`, [f.obra])).rowCount,
      ).toBe(0);
    }
  } finally {
    await b.end();
  }
});
test("Reenvios simultâneos pela porta gravam um único efeito", async ({ page }) => {
  const f = await prepararManutencao(page);
  const r = porta<unknown[]>({ modo: "concorrente", usuario: usuario(f), evento: andamento(f) });
  expect(r).toHaveLength(2);
  expect(r[0]).toEqual(r[1]);
  const b = bancoManutencao();
  await b.connect();
  try {
    for (const tabela of [
      "evento_controle_planejamento",
      "atualizacao_progresso",
      "historico_plano",
    ]) {
      expect(
        (await b.query(`SELECT * FROM ${tabela} WHERE obra_codigo=$1`, [f.obra])).rowCount,
      ).toBe(1);
    }
    expect(
      (await b.query("SELECT versao FROM atividade WHERE id=$1", [f.atividade])).rows[0].versao,
    ).toBe(2);
  } finally {
    await b.end();
  }
});
test("Consultas públicas respeitam Obra e Cliente recebe apenas indicadores", async ({
  page,
  browser,
}) => {
  const f = await prepararManutencao(page);
  const r = porta<Consultas>({ modo: "consulta", usuario: usuario(f), obra: f.obra });
  expect(r.plano.tipo).toBe("PlanoDisponibilizado");
  expect(r.plano.plano?.codigoObra).toBe(f.obra);
  expect(r.indicadores.tipo).toBe("IndicadoresDisponibilizados");
  const headers = { authorization: `Bearer ${f.token}` };
  const previa = await (
    await page.request.get(`${raiz}/${f.obra}/linhas-base/previa`, { headers })
  ).json();
  const aprovada = await (
    await page.request.post(`${raiz}/${f.obra}/linhas-base`, {
      headers,
      data: { nome: "Base para contrato público", revisao: previa.revisao },
    })
  ).json();
  expect(aprovada.tipo).toBe("Aprovada");
  expect(
    porta({ modo: "consulta", usuario: usuario(f), obra: f.obra, linhaId: aprovada.linhaBase.id })
      .plano,
  ).toMatchObject({ tipo: "LinhaDisponibilizada", linhaBase: { id: aprovada.linhaBase.id } });
  const contexto = await browser.newContext({ locale: "pt-BR" });
  try {
    const cliente = await contexto.newPage();
    await cliente.goto(new URL("/", page.url()).href);
    await cliente.getByRole("button", { name: "Entrar", exact: true }).click();
    await cliente.locator("#username").fill("padrao.dev");
    await cliente.locator("#password").fill("senha-dev");
    await cliente.locator("#kc-login").click();
    await expect(cliente.getByRole("button", { name: "Sair", exact: true })).toBeVisible();
    const s = await cliente.evaluate(() => {
      const k = Object.keys(sessionStorage).find((k) => k.startsWith("oidc.user:"));
      return JSON.parse(sessionStorage.getItem(k!)!) as {
        profile: { sub: string };
        access_token: string;
      };
    });
    const b = bancoManutencao();
    await b.connect();
    try {
      await b.query(
        "INSERT INTO vinculo_obra(id,obra_codigo,usuario_id,papel) VALUES ($1,$2,$3,'Cliente')",
        [randomUUID(), f.obra, s.profile.sub],
      );
    } finally {
      await b.end();
    }
    const consulta = porta<Consultas>({
      modo: "consulta",
      usuario: { id: s.profile.sub, nome: "Cliente", email: null, perfis: ["padrao"] },
      obra: f.obra,
    });
    expect(consulta.plano).toEqual({ tipo: "AcessoNegado" });
    expect(Object.keys(consulta.indicadores).sort()).toEqual([
      "atividadesAtrasadas",
      "progressoGeral",
      "tipo",
    ]);
    expect(
      (
        await cliente.request.get(`${raiz}/${f.obra}/impedimentos`, {
          headers: { authorization: `Bearer ${s.access_token}` },
        })
      ).status(),
    ).toBe(403);
  } finally {
    await contexto.close();
  }
});
