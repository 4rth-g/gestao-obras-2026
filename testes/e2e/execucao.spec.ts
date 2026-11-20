import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { randomUUID } from "node:crypto";
import { bancoManutencao, prepararManutencao } from "./apoio-manutencao.ts";
const raiz = "http://127.0.0.1:3000/api/planejamento/obras";
async function sessao(page: Page) {
  return page.evaluate(() => {
    const k = Object.keys(sessionStorage).find((k) => k.startsWith("oidc.user:"));
    if (!k) throw new Error("Sessão ausente");
    return JSON.parse(sessionStorage.getItem(k) ?? "{}") as {
      profile: { sub: string };
      access_token: string;
    };
  });
}
async function abrir(page: Page, obra: string) {
  await page.getByRole("link", { name: "Execução", exact: true }).click();
  await page.getByLabel("Obra da execução", { exact: true }).selectOption(obra);
  await expect(
    page.getByRole("region", { name: "Indicadores da Obra", exact: true }),
  ).toBeVisible();
}
async function editor(page: Page, atividade: string) {
  await page
    .locator(`#execucao-${atividade}`)
    .getByRole("button", { name: "Atualizar progresso", exact: true })
    .click();
  return page.getByRole("region", { name: "Progresso da Atividade", exact: true });
}
async function salvarPelaTela(
  page: Page,
  atividade: string,
  valor: string,
  op: { fim?: string; justificativa?: string } = {},
) {
  const e = await editor(page, atividade);
  await e.getByLabel("Novo progresso (%)", { exact: true }).fill(valor);
  await e.getByLabel("Data de referência do progresso", { exact: true }).fill("2027-01-04");
  if (op.fim) await e.getByLabel("Data real de término", { exact: true }).fill(op.fim);
  if (op.justificativa) await e.getByLabel(/^Justificativa/).fill(op.justificativa);
  await e.getByRole("button", { name: "Salvar progresso", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Progresso atualizado." })).toBeVisible();
}
test("UC-PEX-04: registra início, conclusão e redução mantendo histórico e indicadores", async ({
  page,
}) => {
  const f = await prepararManutencao(page);
  const b = bancoManutencao();
  await b.connect();
  try {
    await b.query("UPDATE atividade SET progresso=0,inicio_real=NULL WHERE id=$1", [f.atividade]);
  } finally {
    await b.end();
  }
  await abrir(page, f.obra);
  await salvarPelaTela(page, f.atividade, "25");
  await expect(page.locator(`#execucao-${f.atividade}`)).toContainText("Início real: 2027-01-04");
  await salvarPelaTela(page, f.atividade, "100", { fim: "2027-01-08" });
  await expect(page.locator(`#execucao-${f.atividade}`)).toContainText("Concluída");
  const e = await editor(page, f.atividade);
  await e.getByLabel("Novo progresso (%)", { exact: true }).fill("20");
  await e.getByRole("button", { name: "Salvar progresso", exact: true }).click();
  await expect(e.getByRole("alert")).toContainText("10 a 500");
  await e.getByLabel(/^Justificativa/).fill("Correção de medição aprovada pela equipe");
  await e.getByRole("button", { name: "Salvar progresso", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Progresso atualizado." })).toBeVisible();
  await page.reload();
  await expect(page.locator(`#execucao-${f.atividade}`)).toContainText("Progresso: 20%");
  await expect(page.locator(`#execucao-${f.atividade}`)).toContainText(
    "Término real: Não registrado",
  );
  await page.getByLabel("Prioridade no cronograma", { exact: true }).selectOption("Crítica");
  await expect(page.getByText("0 Atividade(s) no cronograma.", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Indicadores da Obra", exact: true }),
  ).toContainText("6,67%");
  await page.getByRole("button", { name: "Limpar filtros", exact: true }).click();
  const registros = await editor(page, f.atividade);
  await expect(registros).toContainText("Término real anterior: 2027-01-08");
  await expect(registros).toContainText("Planejamento e Execução");
  const banco = bancoManutencao();
  await banco.connect();
  try {
    const atual = (
      await banco.query(
        "SELECT versao,progresso::text,inicio_real::text,termino_real::text FROM atividade WHERE id=$1",
        [f.atividade],
      )
    ).rows[0];
    expect(atual).toEqual({
      versao: 4,
      progresso: "20.00",
      inicio_real: "2027-01-04",
      termino_real: null,
    });
    const h = (
      await banco.query(
        "SELECT progresso_anterior::text,novo_progresso::text,autor_id,origem FROM atualizacao_progresso WHERE obra_codigo=$1 ORDER BY versao_atividade",
        [f.obra],
      )
    ).rows;
    expect(h.map((r) => [r.progresso_anterior, r.novo_progresso])).toEqual([
      ["0.00", "25.00"],
      ["25.00", "100.00"],
      ["100.00", "20.00"],
    ]);
    expect(
      h.every((r) => r.autor_id === f.usuarioId && r.origem === "Planejamento e Execução"),
    ).toBe(true);
    expect(
      (
        await banco.query(
          "SELECT * FROM historico_plano WHERE obra_codigo=$1 AND acao='Progresso atualizado'",
          [f.obra],
        )
      ).rowCount,
    ).toBe(3);
    for (const sql of [
      "UPDATE atualizacao_progresso SET origem='Planejamento e Execução' WHERE obra_codigo=$1",
      "DELETE FROM atualizacao_progresso WHERE obra_codigo=$1",
    ]) {
      await expect(banco.query(sql, [f.obra])).rejects.toThrow(/imutável/);
    }
  } finally {
    await banco.end();
  }
  expect(
    (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze()).violations,
  ).toEqual([]);
});
test("Responsável Padrão só atualiza a própria; revogação e Cliente não liberam detalhes", async ({
  page,
  browser,
}) => {
  const f = await prepararManutencao(page);
  const contexto = await browser.newContext({ locale: "pt-BR" });
  try {
    const p = await contexto.newPage();
    await p.goto(new URL("/", page.url()).href);
    await p.getByRole("button", { name: "Entrar", exact: true }).click();
    await p.locator("#username").fill("padrao.dev");
    await p.locator("#password").fill("senha-dev");
    await p.locator("#kc-login").click();
    await expect(p.getByRole("button", { name: "Sair", exact: true })).toBeVisible();
    const s = await sessao(p);
    const outro = randomUUID();
    const vinculo = randomUUID();
    const banco = bancoManutencao();
    await banco.connect();
    try {
      await banco.query(
        "INSERT INTO vinculo_obra(id,obra_codigo,usuario_id,papel) VALUES ($1,$2,$3,'Integrante da equipe')",
        [vinculo, f.obra, s.profile.sub],
      );
      await banco.query("UPDATE atividade SET responsavel_id=$1 WHERE id=$2", [
        s.profile.sub,
        f.atividade,
      ]);
      await banco.query(
        "INSERT INTO atividade(id,obra_codigo,etapa_id,codigo,nome,inicio_planejado,termino_planejado,peso,prioridade,responsavel_id) VALUES ($1,$2,$3,'PEX-ATI-0002','Outra Atividade','2027-01-04','2027-01-08',1,'Normal',$4)",
        [outro, f.obra, f.etapa, f.usuarioId],
      );
    } finally {
      await banco.end();
    }
    await abrir(p, f.obra);
    await expect(
      p
        .locator(`#execucao-${f.atividade}`)
        .getByRole("button", { name: "Atualizar progresso", exact: true }),
    ).toBeVisible();
    await expect(
      p
        .locator(`#execucao-${outro}`)
        .getByRole("button", { name: "Atualizar progresso", exact: true }),
    ).toHaveCount(0);
    const headers = { authorization: `Bearer ${s.access_token}` };
    const data = { versao: 1, novoProgresso: 50, dataReferencia: "2027-01-05" };
    expect(
      (
        await p.request.post(`${raiz}/${f.obra}/atividades/${outro}/progresso`, { headers, data })
      ).status(),
    ).toBe(403);
    expect(
      (
        await p.request.post(`${raiz}/${f.obra}/atividades/${f.atividade}/progresso`, {
          headers,
          data: { ...data, origem: "Controle Operacional da Obra" },
        })
      ).status(),
    ).toBe(400);
    expect(
      (
        await p.request.post(`${raiz}/${f.obra}/atividades/${f.atividade}/progresso`, {
          headers,
          data,
        })
      ).status(),
    ).toBe(201);
    const b = bancoManutencao();
    await b.connect();
    try {
      await b.query("UPDATE vinculo_obra SET revogado_em=now() WHERE id=$1", [vinculo]);
    } finally {
      await b.end();
    }
    expect(
      (
        await p.request.post(`${raiz}/${f.obra}/atividades/${f.atividade}/progresso`, {
          headers,
          data: { ...data, versao: 2 },
        })
      ).status(),
    ).toBe(403);
    const c = bancoManutencao();
    await c.connect();
    try {
      await c.query(
        "INSERT INTO vinculo_obra(id,obra_codigo,usuario_id,papel) VALUES ($1,$2,$3,'Cliente')",
        [randomUUID(), f.obra, s.profile.sub],
      );
    } finally {
      await c.end();
    }
    const r = await p.request.get(`${raiz}/${f.obra}/execucao`, { headers });
    expect(r.status()).toBe(200);
    const resumo = await r.json();
    expect(resumo.tipo).toBe("ResumoExecucao");
    expect(resumo).not.toHaveProperty("plano");
    expect(resumo).not.toHaveProperty("progressoEtapas");
    expect(
      (
        await p.request.get(`${raiz}/${f.obra}/atividades/${f.atividade}/progresso`, { headers })
      ).status(),
    ).toBe(403);
    await p.reload();
    await expect(p.getByRole("region", { name: "Indicadores da Obra", exact: true })).toBeVisible();
    await expect(
      p.getByRole("region", { name: "Cronograma de Atividades", exact: true }),
    ).toHaveCount(0);
  } finally {
    await contexto.close();
  }
});
test("RF-PEX-39: medição concorrente preserva formulário e permite recarga", async ({ page }) => {
  const f = await prepararManutencao(page);
  await abrir(page, f.obra);
  const e = await editor(page, f.atividade);
  await e.getByLabel("Novo progresso (%)", { exact: true }).fill("55");
  const headers = { authorization: `Bearer ${f.token}` };
  expect(
    (
      await page.request.post(`${raiz}/${f.obra}/atividades/${f.atividade}/progresso`, {
        headers,
        data: { versao: 1, novoProgresso: 60, dataReferencia: "2027-01-05" },
      })
    ).status(),
  ).toBe(201);
  await e.getByRole("button", { name: "Salvar progresso", exact: true }).click();
  await expect(e.getByRole("alert")).toContainText("alterada por outra pessoa");
  await expect(e.getByLabel("Novo progresso (%)", { exact: true })).toHaveValue("55");
  page.once("dialog", (d) => d.accept());
  await e.getByRole("button", { name: "Recarregar progresso atual", exact: true }).click();
  await expect(e.getByLabel("Novo progresso (%)", { exact: true })).toHaveValue("60");
  await e.getByLabel("Novo progresso (%)", { exact: true }).fill("70");
  await e.getByRole("button", { name: "Salvar progresso", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Progresso atualizado." })).toBeVisible();
});
test("Duas medições da mesma versão gravam somente uma atualização", async ({ page }) => {
  const f = await prepararManutencao(page);
  const headers = { authorization: `Bearer ${f.token}` };
  const respostas = await Promise.all(
    [50, 60].map((novoProgresso) =>
      page.request.post(`${raiz}/${f.obra}/atividades/${f.atividade}/progresso`, {
        headers,
        data: { versao: 1, novoProgresso, dataReferencia: "2027-01-05" },
      }),
    ),
  );
  expect(respostas.map((r) => r.status()).sort()).toEqual([201, 409]);
  expect(await respostas.find((r) => r.status() === 409)!.json()).toMatchObject({
    tipo: "Conflito",
  });
  const b = bancoManutencao();
  await b.connect();
  try {
    expect(
      (await b.query("SELECT * FROM atualizacao_progresso WHERE obra_codigo=$1", [f.obra]))
        .rowCount,
    ).toBe(1);
    expect(
      (await b.query("SELECT versao FROM atividade WHERE id=$1", [f.atividade])).rows[0].versao,
    ).toBe(2);
    expect(
      (
        await b.query(
          "SELECT * FROM historico_plano WHERE obra_codigo=$1 AND acao='Progresso atualizado'",
          [f.obra],
        )
      ).rowCount,
    ).toBe(1);
  } finally {
    await b.end();
  }
});
