import { test, expect, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { prepararManutencao, bancoManutencao } from "./apoio-manutencao.ts";
test.setTimeout(60000);
function porta<T = { tipo: string; id: string }>(dados: unknown): T {
  return JSON.parse(
    execFileSync(
      process.execPath,
      ["--env-file-if-exists=.env", "testes/e2e/apoio-realocacao.mjs"],
      { input: JSON.stringify(dados), encoding: "utf8", timeout: 30000 },
    ),
  ) as T;
}
function evento(f: { obra: string; atividade: string }) {
  return {
    tipo: "OcorrenciaMaoDeObra",
    chaveOrigem: `OC-2026-T-${randomUUID().slice(0, 8)}`,
    ocorrenciaId: randomUUID(),
    obra: f.obra,
    atividadeId: f.atividade,
    motivo: "Indisponibilidade de mão de obra no canteiro",
  };
}
function usuario(f: { usuarioId: string }) {
  return { id: f.usuarioId, nome: "Admin de teste", email: null, perfis: ["administrador"] };
}
async function entrar(page: Page, nome: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await page.locator("#username").fill(nome);
  await page.locator("#password").fill("senha-dev");
  await page.locator("#kc-login").click();
  await expect(page.getByRole("button", { name: "Sair", exact: true })).toBeVisible();
  return page.evaluate(() => {
    const k = Object.keys(sessionStorage).find((k) => k.startsWith("oidc.user:"));
    if (!k) throw new Error("Sessão ausente");
    return JSON.parse(sessionStorage.getItem(k)!) as {
      access_token: string;
      profile: { sub: string };
    };
  });
}
test("UC-PES-03: solicitação aparece na T-PES-4 e atendimento preserva origem após recarregar", async ({
  page,
}) => {
  const f = await prepararManutencao(page),
    e = evento(f),
    u = usuario(f);
  const r = porta({ usuario: u, evento: e });
  const headers = { authorization: `Bearer ${f.token}` };
  const rota = `/api/pessoas/obras/${f.obra}/realocacoes`;
  await page.getByRole("link", { name: "Alocações", exact: true }).click();
  await page.getByLabel("Obra da alocação", { exact: true }).selectOption(f.obra);
  const painel = page.getByRole("region", { name: "Solicitações de realocação", exact: true });
  await expect(painel).toContainText(e.motivo);
  await painel
    .getByRole("button", { name: `Marcar ocorrência ${e.chaveOrigem} como atendida`, exact: true })
    .click();
  await expect(painel.getByRole("status")).toContainText("Solicitação marcada como atendida.");
  await page.reload();
  await page.getByLabel("Obra da alocação", { exact: true }).selectOption(f.obra);
  await painel.getByLabel("Situação das solicitações", { exact: true }).selectOption("Atendida");
  await expect(painel).toContainText(e.chaveOrigem);
  await expect(painel).toContainText(f.usuarioId);
  const lista = await page.request.get(rota, { headers });
  const dados = await lista.json();
  expect(dados.solicitacoes).toHaveLength(1);
  expect(dados.solicitacoes[0]).toMatchObject({
    id: r.id,
    situacao: "Atendida",
    atendidaPor: f.usuarioId,
    motivo: e.motivo,
    ocorrenciaId: e.ocorrenciaId,
  });
  expect(dados.solicitacoes[0].atendidaEm).toBeTruthy();
  expect(dados.solicitacoes[0]).not.toHaveProperty("impressao");
  expect(porta({ usuario: u, evento: e })).toEqual(r);
  const repetido = await page.request.post(`${rota}/${r.id}/atender`, { headers });
  expect((await repetido.json()).solicitacao).toEqual(dados.solicitacoes[0]);
  const b = bancoManutencao();
  await b.connect();
  try {
    expect(
      (await b.query("SELECT id FROM alocacao_pessoa WHERE obra_codigo=$1", [f.obra])).rowCount,
    ).toBe(0);
    await expect(
      b.query("UPDATE solicitacao_realocacao SET motivo='Alterado' WHERE id=$1", [r.id]),
    ).rejects.toThrow();
    await expect(
      b.query("DELETE FROM solicitacao_realocacao WHERE id=$1", [r.id]),
    ).rejects.toThrow();
  } finally {
    await b.end();
  }
  expect(
    (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze()).violations,
  ).toEqual([]);
  expect((await page.request.post(rota, { headers, data: e })).status()).toBe(404);
});
test("RI-07: recebimento concorrente é único, rejeita conteúdo alterado e exige transação", async ({
  page,
}) => {
  const f = await prepararManutencao(page),
    e = evento(f),
    u = usuario(f);
  const resultados = porta<{ tipo: string; id: string }[]>({
    usuario: u,
    evento: e,
    modo: "concorrente",
  });
  expect(resultados[0]).toEqual(resultados[1]);
  expect(
    porta({ usuario: u, evento: { ...e, motivo: "Motivo diferente" }, aceitarErro: true }),
  ).toMatchObject({ tipo: "ChaveReutilizada" });
  expect(
    porta({ usuario: u, evento: { ...e, chaveOrigem: "OUTRA-CHAVE" }, aceitarErro: true }),
  ).toMatchObject({ tipo: "ChaveReutilizada" });
  const fora = porta<{ erro: string }>({
    usuario: u,
    evento: evento(f),
    modo: "fora",
    aceitarErro: true,
  });
  expect(fora.erro).toContain("transação");
  const b = bancoManutencao();
  await b.connect();
  try {
    expect(
      (await b.query("SELECT id FROM solicitacao_realocacao WHERE obra_codigo=$1", [f.obra]))
        .rowCount,
    ).toBe(1);
  } finally {
    await b.end();
  }
});
test("RI-07: falha posterior da origem reverte solicitação e referência de Etapa", async ({
  page,
}) => {
  const f = await prepararManutencao(page),
    e = evento(f);
  expect(porta({ usuario: usuario(f), evento: e, modo: "rollback" })).toEqual({ rollback: true });
  const b = bancoManutencao();
  await b.connect();
  try {
    expect(
      (await b.query("SELECT id FROM solicitacao_realocacao WHERE obra_codigo=$1", [f.obra]))
        .rowCount,
    ).toBe(0);
    expect(
      (
        await b.query("SELECT chave FROM referencia_etapa WHERE obra_codigo=$1 AND chave=$2", [
          f.obra,
          `Realocacao:${e.ocorrenciaId}`,
        ])
      ).rowCount,
    ).toBe(0);
    expect((await b.query("SELECT nome FROM obra WHERE codigo=$1", [f.obra])).rows[0].nome).toBe(
      `Manutenção E2E ${f.obra}`,
    );
  } finally {
    await b.end();
  }
});
test("UC-PES-03: vínculo, Obra autorizada, encerramento e concorrência de atendimento", async ({
  page,
  browser,
}) => {
  const f = await prepararManutencao(page),
    e = evento(f),
    recebido = porta({ usuario: usuario(f), evento: e });
  const rota = `/api/pessoas/obras/${f.obra}/realocacoes`;
  const contexto = await browser.newContext({ baseURL: new URL(page.url()).origin });
  try {
    const outra = await contexto.newPage(),
      g = await entrar(outra, "gestor.dev");
    const headers = { authorization: `Bearer ${g.access_token}` };
    expect((await outra.request.get(rota, { headers })).status()).toBe(403);
    const b = bancoManutencao();
    await b.connect();
    const segunda = `${f.obra}-B`;
    try {
      await b.query(
        "INSERT INTO vinculo_obra(id,obra_codigo,usuario_id,papel) VALUES ($1,$2,$3,'Gestor da obra')",
        [randomUUID(), f.obra, g.profile.sub],
      );
      await b.query(
        "INSERT INTO obra(codigo,nome,tipo,cidade,uf,inicio_previsto,termino_previsto) VALUES ($1,'Outra obra','residencial','Aracaju','SE','2027-01-01','2027-12-31')",
        [segunda],
      );
    } finally {
      await b.end();
    }
    const resultados = await Promise.all(
      [1, 2].map(() => outra.request.post(`${rota}/${recebido.id}/atender`, { headers })),
    );
    expect(resultados.every((r) => r.ok())).toBe(true);
    const primeiro = await resultados[0]!.json();
    expect(await resultados[1]!.json()).toEqual(primeiro);
    expect(primeiro.solicitacao.atendidaPor).toBe(g.profile.sub);
    const admin = { authorization: `Bearer ${f.token}` };
    expect(
      (
        await page.request.post(
          `/api/pessoas/obras/${segunda}/realocacoes/${recebido.id}/atender`,
          { headers: admin },
        )
      ).status(),
    ).toBe(404);
    const pendente = porta({ usuario: usuario(f), evento: evento(f) });
    const db = bancoManutencao();
    await db.connect();
    try {
      await db.query(
        "UPDATE vinculo_obra SET revogado_em=CURRENT_TIMESTAMP WHERE obra_codigo=$1 AND usuario_id=$2",
        [f.obra, g.profile.sub],
      );
      await db.query("UPDATE obra SET situacao='Concluída' WHERE codigo=$1", [f.obra]);
    } finally {
      await db.end();
    }
    expect((await outra.request.post(`${rota}/${pendente.id}/atender`, { headers })).status()).toBe(
      403,
    );
    expect(
      (await page.request.post(`${rota}/${pendente.id}/atender`, { headers: admin })).status(),
    ).toBe(409);
    expect((await page.request.get(rota, { headers: admin })).ok()).toBe(true);
  } finally {
    await contexto.close();
  }
});
