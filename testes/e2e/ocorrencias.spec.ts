import { randomUUID, createHash } from "node:crypto";
import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { prepararManutencao, bancoManutencao } from "./apoio-manutencao.ts";

test.setTimeout(60000);
const api = (obra: string) => `http://127.0.0.1:3000/api/controle/obras/${obra}/ocorrencias`;
const headers = (token: string) => ({ authorization: `Bearer ${token}` });
function dados(atividadeId?: string) {
  return {
    chaveComando: randomUUID(),
    ...(atividadeId ? { atividadeId } : {}),
    categoria: "Mão de obra",
    gravidade: "Alta",
    descricao: "Equipe indisponível na escavação",
    impactoDias: 2,
    impactoCentavos: 0,
    indisponibilidadePessoal: !!atividadeId,
  };
}
async function entrar(page: Page, nome: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await page.locator("#username").fill(nome);
  await page.locator("#password").fill("senha-dev");
  await page.locator("#kc-login").click();
  await expect(page.getByRole("button", { name: "Sair", exact: true })).toBeVisible();
  return page.evaluate(() => {
    const chave = Object.keys(sessionStorage).find((c) => c.startsWith("oidc.user:"));
    if (!chave) throw new Error("Sessão ausente");
    return JSON.parse(sessionStorage.getItem(chave)!) as {
      access_token: string;
      profile: { sub: string };
    };
  });
}

test("UC-CTL-01: formulário grava origem real, repassa a PEX/PES, anexa e recupera evidência após recarregar", async ({
  page,
}) => {
  const f = await prepararManutencao(page);
  await page.getByRole("link", { name: "Ocorrências", exact: true }).click();
  await page.getByLabel("Obra da ocorrência", { exact: true }).selectOption(f.obra);
  await expect(page.getByLabel("Etapa ou Atividade (opcional)")).toBeVisible();
  await page.getByLabel("Etapa ou Atividade (opcional)").selectOption(`atividade:${f.atividade}`);
  await page.getByLabel("Categoria", { exact: true }).selectOption("Mão de obra");
  await page.getByLabel("Gravidade", { exact: true }).selectOption("Alta");
  await page.getByLabel("Descrição da ocorrência").fill("Equipe indisponível na escavação");
  await page.getByLabel("Impacto estimado em prazo (dias)").fill("2");
  await page.getByLabel("Indisponibilidade de mão de obra").check();
  await page.getByRole("button", { name: "Registrar ocorrência", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: /^Ocorrência OC-/ })).toBeVisible();
  const db = bancoManutencao();
  await db.connect();
  let id: string, codigo: string;
  try {
    const registro = await db.query(
      "SELECT id,codigo,autor_id,descricao,situacao FROM ocorrencia WHERE obra_codigo=$1",
      [f.obra],
    );
    expect(registro.rowCount).toBe(1);
    ({ id, codigo } = registro.rows[0]);
    expect(codigo).toMatch(/^OC-\d{4}-\d{3,}$/);
    expect(registro.rows[0]).toMatchObject({ autor_id: f.usuarioId, situacao: "Aberta" });
    expect(
      (
        await db.query(
          "SELECT ocorrencia_id,atividade_id FROM solicitacao_realocacao WHERE obra_codigo=$1",
          [f.obra],
        )
      ).rows,
    ).toEqual([{ ocorrencia_id: id, atividade_id: f.atividade }]);
    expect(
      (
        await db.query(
          "SELECT chave_origem,atividade_id FROM impedimento_controle WHERE obra_codigo=$1",
          [f.obra],
        )
      ).rows,
    ).toEqual([{ chave_origem: codigo, atividade_id: f.atividade }]);
    expect(
      (
        await db.query("SELECT chave FROM referencia_etapa WHERE obra_codigo=$1 AND chave=$2", [
          f.obra,
          `Ocorrencia:${id}`,
        ])
      ).rowCount,
    ).toBe(1);
  } finally {
    await db.end();
  }
  const bytes = Buffer.from("%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n");
  await page
    .getByLabel(`Anexar evidência à ocorrência ${codigo!}`, { exact: true })
    .setInputFiles({ name: "vistoria.pdf", mimeType: "application/pdf", buffer: bytes });
  await expect(page.getByRole("status").filter({ hasText: "Evidência anexada." })).toBeVisible();
  await page.reload();
  await page.getByLabel("Obra da ocorrência", { exact: true }).selectOption(f.obra);
  await expect(
    page.getByRole("heading", { name: `${codigo!} — Mão de obra`, exact: true }),
  ).toBeVisible();
  const lista = await page.request.get(api(f.obra), { headers: headers(f.token) });
  expect(lista.status()).toBe(200);
  const evidencia = (await lista.json()).evidencias[0];
  expect(evidencia.hash).toBe(createHash("sha256").update(bytes).digest("hex"));
  expect(evidencia.tamanho).toBe(bytes.length);
  const arquivo = await page.request.get(`${api(f.obra)}/evidencias/${evidencia.id}`, {
    headers: headers(f.token),
  });
  expect(arquivo.status()).toBe(200);
  expect(await arquivo.body()).toEqual(bytes);
  expect(arquivo.headers()["content-disposition"]).toContain("attachment;");
  const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(axe.violations).toEqual([]);
});

test("UC-CTL-01: repete comando sem duplicar, aceita prazo na Obra/Etapa e preserva correção e histórico", async ({
  page,
}) => {
  const f = await prepararManutencao(page);
  const d = dados();
  const op = { headers: headers(f.token), data: d };
  const simultaneos = await Promise.all([
    page.request.post(api(f.obra), op),
    page.request.post(api(f.obra), op),
  ]);
  expect(simultaneos.map((r) => r.status())).toEqual([201, 201]);
  const original = await simultaneos[0].json();
  expect(await simultaneos[1].json()).toEqual(original);
  expect(
    (
      await page.request.post(api(f.obra), { ...op, data: { ...d, descricao: "Outro conteúdo" } })
    ).status(),
  ).toBe(409);
  const etapa = await page.request.post(api(f.obra), {
    ...op,
    data: { ...dados(), etapaId: f.etapa },
  });
  expect(etapa.status()).toBe(201);
  const correcao = await page.request.post(api(f.obra), {
    ...op,
    data: {
      ...dados(),
      impactoDias: 0,
      corrigeId: original.id,
      descricao: "Retificação preservando o relato anterior",
    },
  });
  expect(correcao.status()).toBe(201);
  const mudar = (situacao: string, versao: number) =>
    page.request.post(`${api(f.obra)}/${original.id}/situacao`, {
      headers: headers(f.token),
      data: { situacao, versao },
    });
  expect((await mudar("Fechada", 1)).status()).toBe(400);
  const concorrentes = await Promise.all([mudar("Em análise", 1), mudar("Em análise", 1)]);
  expect(concorrentes.map((r) => r.status()).sort()).toEqual([201, 409]);
  expect((await mudar("Resolvida", 2)).status()).toBe(201);
  expect((await mudar("Fechada", 3)).status()).toBe(201);
  const db = bancoManutencao();
  await db.connect();
  try {
    const alvos = await db.query(
      "SELECT atividade_id,etapa_id FROM impedimento_controle WHERE obra_codigo=$1 ORDER BY etapa_id NULLS FIRST",
      [f.obra],
    );
    expect(alvos.rows).toEqual([
      { atividade_id: null, etapa_id: null },
      { atividade_id: null, etapa_id: f.etapa },
    ]);
    expect(
      (
        await db.query("SELECT descricao,situacao,versao FROM ocorrencia WHERE id=$1", [
          original.id,
        ])
      ).rows[0],
    ).toEqual({ descricao: d.descricao, situacao: "Fechada", versao: 4 });
    expect(
      (
        await db.query(
          "SELECT situacao FROM historico_ocorrencia WHERE ocorrencia_id=$1 ORDER BY versao",
          [original.id],
        )
      ).rows.map((r) => r.situacao),
    ).toEqual(["Aberta", "Em análise", "Resolvida", "Fechada"]);
    await expect(db.query("DELETE FROM ocorrencia WHERE id=$1", [original.id])).rejects.toThrow();
    await expect(
      db.query("UPDATE ocorrencia SET descricao='Apagando o relato' WHERE id=$1", [original.id]),
    ).rejects.toThrow();
    await expect(
      db.query("DELETE FROM historico_ocorrencia WHERE ocorrencia_id=$1", [original.id]),
    ).rejects.toThrow();
  } finally {
    await db.end();
  }
});

test("UC-CTL-01: Integrante registra, Técnico altera situação, revogação e acesso entre Obras são recusados", async ({
  page,
  browser,
}) => {
  const f = await prepararManutencao(page);
  const contexto = await browser.newContext({ locale: "pt-BR" });
  try {
    const p = await contexto.newPage();
    const sessao = await entrar(p, "padrao.dev");
    const h = headers(sessao.access_token);
    expect((await p.request.get(api(f.obra), { headers: h })).status()).toBe(403);
    const db = bancoManutencao();
    await db.connect();
    const vinculo = randomUUID();
    try {
      await db.query(
        "INSERT INTO vinculo_obra(id,obra_codigo,usuario_id,papel) VALUES ($1,$2,$3,'Integrante da equipe')",
        [vinculo, f.obra, sessao.profile.sub],
      );
      const r = await p.request.post(api(f.obra), { headers: h, data: dados(f.atividade) });
      expect(r.status()).toBe(201);
      const o = await r.json();
      const url = `${api(f.obra)}/${o.id}/situacao`;
      expect(
        (
          await p.request.post(url, { headers: h, data: { situacao: "Em análise", versao: 1 } })
        ).status(),
      ).toBe(403);
      await db.query("UPDATE vinculo_obra SET papel='Responsável técnico' WHERE id=$1", [vinculo]);
      expect(
        (
          await p.request.post(url, { headers: h, data: { situacao: "Em análise", versao: 1 } })
        ).status(),
      ).toBe(201);
      expect(
        (
          await p.request.post(api(f.obra), {
            headers: h,
            data: { ...dados(randomUUID()), indisponibilidadePessoal: false },
          })
        ).status(),
      ).toBe(400);
      const anexo = await page.request.post(`${api(f.obra)}/${o.id}/evidencias`, {
        headers: headers(f.token),
        multipart: {
          chaveComando: randomUUID(),
          arquivo: {
            name: "falso.png",
            mimeType: "image/png",
            buffer: Buffer.from("<html>não é imagem</html>"),
          },
        },
      });
      expect(anexo.status()).toBe(400);
      await db.query("UPDATE vinculo_obra SET revogado_em=CURRENT_TIMESTAMP WHERE id=$1", [
        vinculo,
      ]);
      expect((await p.request.get(api(f.obra), { headers: h })).status()).toBe(403);
      expect(
        (await p.request.post(api(f.obra), { headers: h, data: dados(f.atividade) })).status(),
      ).toBe(403);
      await db.query(
        "INSERT INTO vinculo_obra(id,obra_codigo,usuario_id,papel) VALUES ($1,$2,$3,'Cliente')",
        [randomUUID(), f.obra, sessao.profile.sub],
      );
      expect((await p.request.get(api(f.obra), { headers: h })).status()).toBe(403);
      await db.query("UPDATE obra SET situacao='Concluída' WHERE codigo=$1", [f.obra]);
      expect(
        (
          await page.request.post(api(f.obra), {
            headers: headers(f.token),
            data: dados(f.atividade),
          })
        ).status(),
      ).toBe(409);
    } finally {
      await db.end();
    }
  } finally {
    await contexto.close();
  }
});

test("UC-CTL-01 E1: entrega alerta financeiro; reenvio recupera PES sem duplicar PEX", async ({
  page,
}) => {
  const f = await prepararManutencao(page);
  await page.getByRole("link", { name: "Ocorrências", exact: true }).click();
  await page.getByLabel("Obra da ocorrência").selectOption(f.obra);
  await page.getByLabel("Descrição da ocorrência").fill("Impacto financeiro sob análise");
  await page.getByLabel("Impacto estimado em custo (R$)").fill("123.45");
  await page.getByRole("button", { name: "Registrar ocorrência", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: /^Ocorrência OC-/ })).toBeVisible();
  await expect(page.getByText("Orçamento: entregue", { exact: true })).toBeVisible();
  const db = bancoManutencao();
  await db.connect();
  // Falha somente no consumidor PES e somente na Obra desta fixture.
  const nome = `teste_oco_${randomUUID().replaceAll("-", "")}`;
  try {
    await db.query(
      `CREATE FUNCTION ${nome}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Falha PES controlada no teste'; END; $$`,
    );
    await db.query(
      `CREATE TRIGGER ${nome} BEFORE INSERT ON solicitacao_realocacao FOR EACH ROW WHEN (NEW.obra_codigo = '${f.obra}') EXECUTE FUNCTION ${nome}()`,
    );
    const resposta = await page.request.post(api(f.obra), {
      headers: headers(f.token),
      data: dados(f.atividade),
    });
    expect(resposta.status()).toBe(201);
    const o = await resposta.json();
    expect(
      (await db.query("SELECT count(*)::int AS n FROM ocorrencia WHERE obra_codigo=$1", [f.obra]))
        .rows[0].n,
    ).toBe(2);
    expect(
      (
        await db.query(
          "SELECT count(*)::int AS n FROM solicitacao_realocacao WHERE obra_codigo=$1",
          [f.obra],
        )
      ).rows[0].n,
    ).toBe(0);
    const entregas = await db.query(
      "SELECT destino,entregue FROM entrega_ocorrencia WHERE ocorrencia_id=$1 ORDER BY destino",
      [o.id],
    );
    expect(entregas.rows).toEqual([
      { destino: "Pessoas", entregue: false },
      { destino: "Planejamento", entregue: true },
    ]);
    expect(
      (
        await db.query("SELECT count(*)::int AS n FROM impedimento_controle WHERE obra_codigo=$1", [
          f.obra,
        ])
      ).rows[0].n,
    ).toBe(1);
    await db.query(`DROP TRIGGER ${nome} ON solicitacao_realocacao`);
    const reenvio = await page.request.post(`${api(f.obra)}/${o.id}/repasses`, {
      headers: headers(f.token),
      data: {},
    });
    expect(reenvio.status()).toBe(201);
    expect((await reenvio.json()).pendentes).toBe(0);
    await page.request.post(`${api(f.obra)}/${o.id}/repasses`, {
      headers: headers(f.token),
      data: {},
    });
    expect(
      (
        await db.query(
          "SELECT count(*)::int AS n FROM solicitacao_realocacao WHERE obra_codigo=$1",
          [f.obra],
        )
      ).rows[0].n,
    ).toBe(1);
    expect(
      (
        await db.query("SELECT count(*)::int AS n FROM impedimento_controle WHERE obra_codigo=$1", [
          f.obra,
        ])
      ).rows[0].n,
    ).toBe(1);
    expect(
      (
        await db.query(
          "SELECT impacto_custo::text FROM ocorrencia WHERE obra_codigo=$1 AND impacto_custo>0",
          [f.obra],
        )
      ).rows,
    ).toEqual([{ impacto_custo: "123.45" }]);
  } finally {
    await db.query(`DROP TRIGGER IF EXISTS ${nome} ON solicitacao_realocacao`);
    await db.query(`DROP FUNCTION IF EXISTS ${nome}()`);
    await db.end();
  }
});
