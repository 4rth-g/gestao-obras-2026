import { test, expect, type Page } from "@playwright/test";
import { randomUUID, randomInt } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { prepararManutencao, bancoManutencao } from "./apoio-manutencao.ts";
function cpf() {
  const d = String(randomInt(100000000, 999999999)).split("").map(Number);
  for (const n of [9, 10]) d.push(((d.reduce((s, v, i) => s + v * (n + 1 - i), 0) * 10) % 11) % 10);
  return d.join("");
}
async function pessoas(page: Page, token: string) {
  const headers = { authorization: `Bearer ${token}` };
  const tag = randomUUID().slice(0, 8);
  const f = await page.request.post("/api/pessoas/funcao", {
    headers,
    data: { dados: { nome: `Função ${tag}`, ativo: true } },
  });
  expect(f.ok()).toBe(true);
  const funcaoId = (await f.json()).id;
  const ids: string[] = [];
  for (let i = 0; i < 2; i++) {
    const r = await page.request.post("/api/pessoas/pessoa", {
      headers,
      data: {
        dados: {
          nome: `Pessoa ${tag} ${i}`,
          cpf: cpf(),
          funcaoId,
          diariaCentavos: 12345,
          ativo: true,
          qualificacoes: [{ tipo: "NR-35", validade: "2028-12-31" }],
        },
      },
    });
    expect(r.ok()).toBe(true);
    ids.push((await r.json()).id);
  }
  const nomeEquipe = `Equipe ${tag}`;
  const eq = await page.request.post("/api/pessoas/equipe", {
    headers,
    data: { dados: { nome: nomeEquipe, liderId: ids[0], membros: ids, ativo: true } },
  });
  expect(eq.ok()).toBe(true);
  return { headers, ids, equipeId: (await eq.json()).id, nomeEquipe };
}
function comando(atividadeId: string, pessoaId: string) {
  return {
    chaveComando: randomUUID(),
    atividadeId,
    pessoaId,
    inicio: "2027-01-04",
    fim: "2027-01-08",
  };
}
async function autenticar(page: Page, nome: string) {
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
test("UC-PES-02: Equipe alocada pelo formulário persiste e fornece disponibilidade real", async ({
  page,
}) => {
  const f = await prepararManutencao(page),
    p = await pessoas(page, f.token);
  await page.getByRole("link", { name: "Alocações", exact: true }).click();
  await page.getByLabel("Obra da alocação", { exact: true }).selectOption(f.obra);
  await expect(
    page.getByRole("option", { name: "PEX-ATI-0001 — Escavação", exact: true }),
  ).toHaveCount(1);
  await page.getByLabel("Atividade da alocação", { exact: true }).selectOption(f.atividade);
  await page.getByLabel("Alocar", { exact: true }).selectOption("equipe");
  await page.getByLabel("Pessoa ou Equipe", { exact: true }).selectOption(p.equipeId);
  await page.getByRole("button", { name: "Confirmar alocação", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Alocação gravada." })).toBeVisible();
  await page.reload();
  await page.getByLabel("Obra da alocação", { exact: true }).selectOption(f.obra);
  await expect(page.getByRole("region", { name: "Agenda de Pessoas", exact: true })).toContainText(
    "2027-01-04 a 2027-01-08",
  );
  const rota = `/api/pessoas/obras/${f.obra}/alocacoes`;
  const disp = await page.request.get(
    `${rota}/disponibilidade/${p.ids[0]}?inicio=2027-01-04&fim=2027-01-08`,
    { headers: p.headers },
  );
  expect(disp.ok()).toBe(true);
  expect(await disp.json()).toMatchObject({
    disponivel: false,
    qualificacoes: [{ tipo: "NR-35" }],
  });
  const catalogo = (await (await page.request.get("/api/pessoas", { headers: p.headers })).json())
    .catalogo;
  const pessoa = catalogo.pessoas.find((a: { id: string }) => a.id === p.ids[0]);
  const { id: _id, versao, ...dados } = pessoa;
  void _id;
  expect(
    (
      await page.request.put(`/api/pessoas/pessoa/${p.ids[0]}`, {
        headers: p.headers,
        data: { versao, dados: { ...dados, ativo: false, diariaCentavos: 99999 } },
      })
    ).ok(),
  ).toBe(true);
  const fonte = await page.request.get(`/api/planejamento/obras/${f.obra}/impedimentos`, {
    headers: p.headers,
  });
  expect(fonte.ok()).toBe(true);
  const resultado = await fonte.json();
  expect(
    resultado.fontes.find((f: { origem: string }) => f.origem === "Pessoas e Equipes"),
  ).toMatchObject({
    situacao: "Disponivel",
    impedimentos: [
      { tipo: "Indisponibilidade", atividadeId: f.atividade, recurso: { id: p.ids[0] } },
    ],
  });
  const texto = JSON.stringify(await (await page.request.get(rota, { headers: p.headers })).json());
  expect(texto).not.toMatch(/cpf|diaria|impressao|autorId/);
  const b = bancoManutencao();
  await b.connect();
  try {
    const q = await b.query(
      "SELECT pessoa_id,diaria_snapshot::text,lote_equipe FROM alocacao_pessoa WHERE obra_codigo=$1",
      [f.obra],
    );
    expect(q.rows).toHaveLength(2);
    expect(q.rows.every((r) => r.diaria_snapshot === "123.45")).toBe(true);
    expect(new Set(q.rows.map((r) => r.lote_equipe)).size).toBe(1);
  } finally {
    await b.end();
  }
  expect(
    (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze()).violations,
  ).toEqual([]);
});
test("UC-PES-02: concorrência, repetição, conflito entre Obras e lote sem gravação parcial", async ({
  page,
}) => {
  const f = await prepararManutencao(page),
    p = await pessoas(page, f.token),
    rota = `/api/pessoas/obras/${f.obra}/alocacoes`;
  const comandos = [comando(f.atividade, p.ids[0]!), comando(f.atividade, p.ids[0]!)];
  const respostas = await Promise.all(
    comandos.map((data) => page.request.post(rota, { headers: p.headers, data })),
  );
  expect(respostas.map((r) => r.status()).sort()).toEqual([201, 409]);
  const vencedor = respostas.findIndex((r) => r.status() === 201);
  const resultado = await respostas[vencedor]!.json();
  const repeticao = await page.request.post(rota, { headers: p.headers, data: comandos[vencedor] });
  expect(await repeticao.json()).toEqual(resultado);
  const lote = await page.request.post(rota, {
    headers: p.headers,
    data: {
      chaveComando: randomUUID(),
      atividadeId: f.atividade,
      equipeId: p.equipeId,
      inicio: "2027-01-04",
      fim: "2027-01-08",
    },
  });
  expect(lote.status()).toBe(409);
  expect((await lote.json()).tipo).toBe("ConflitoAgenda");
  const b = bancoManutencao();
  await b.connect();
  const obra = `${f.obra}-B`,
    etapa = randomUUID(),
    atividade = randomUUID();
  try {
    expect(
      (await b.query("SELECT id FROM alocacao_pessoa WHERE pessoa_id=$1", [p.ids[1]])).rowCount,
    ).toBe(0);
    await b.query(
      "INSERT INTO obra(codigo,nome,tipo,cidade,uf,inicio_previsto,termino_previsto) VALUES ($1,'Outra obra','residencial','Aracaju','SE','2027-01-01','2027-12-31')",
      [obra],
    );
    await b.query(
      "INSERT INTO etapa(id,obra_codigo,codigo,nome,nome_normalizado,ordem,peso,inicio_planejado,termino_planejado) VALUES ($1,$2,'PEX-ETA-001','Fundação','fundacao',1,1,'2027-01-04','2027-02-26')",
      [etapa, obra],
    );
    await b.query(
      "INSERT INTO atividade(id,obra_codigo,etapa_id,codigo,nome,inicio_planejado,termino_planejado,peso,prioridade,responsavel_id) VALUES ($1,$2,$3,'PEX-ATI-0001','Outra atividade','2027-01-04','2027-01-08',1,'Normal',$4)",
      [atividade, obra, etapa, f.usuarioId],
    );
  } finally {
    await b.end();
  }
  const cruzado = await page.request.post(`/api/pessoas/obras/${obra}/alocacoes`, {
    headers: p.headers,
    data: comando(atividade, p.ids[0]!),
  });
  expect(cruzado.status()).toBe(409);
  const consecutivo = await page.request.post(rota, {
    headers: p.headers,
    data: { ...comando(f.atividade, p.ids[0]!), inicio: "2027-01-09", fim: "2027-01-10" },
  });
  expect(consecutivo.ok()).toBe(true);
});
test("UC-PES-02: Gestor exige vínculo e revogação e encerramento bloqueiam gravação", async ({
  page,
  browser,
}) => {
  const f = await prepararManutencao(page),
    p = await pessoas(page, f.token),
    rota = `/api/pessoas/obras/${f.obra}/alocacoes`;
  const contexto = await browser.newContext({ baseURL: new URL(page.url()).origin });
  const outra = await contexto.newPage();
  try {
    const gestor = await autenticar(outra, "gestor.dev");
    const headers = { authorization: `Bearer ${gestor.access_token}` };
    expect((await outra.request.get(rota, { headers })).status()).toBe(403);
    const b = bancoManutencao();
    await b.connect();
    try {
      await b.query(
        "INSERT INTO vinculo_obra(id,obra_codigo,usuario_id,papel) VALUES ($1,$2,$3,'Gestor da obra')",
        [randomUUID(), f.obra, gestor.profile.sub],
      );
    } finally {
      await b.end();
    }
    expect((await outra.request.get(rota, { headers })).ok()).toBe(true);
    const data = comando(f.atividade, p.ids[0]!);
    expect((await outra.request.post(rota, { headers, data })).ok()).toBe(true);
    const db = bancoManutencao();
    await db.connect();
    try {
      await db.query(
        "UPDATE vinculo_obra SET revogado_em=CURRENT_TIMESTAMP WHERE obra_codigo=$1 AND usuario_id=$2",
        [f.obra, gestor.profile.sub],
      );
      await db.query("UPDATE obra SET situacao='Concluída' WHERE codigo=$1", [f.obra]);
    } finally {
      await db.end();
    }
    expect((await outra.request.post(rota, { headers, data })).status()).toBe(403);
    const encerrada = await page.request.post(rota, {
      headers: p.headers,
      data: comando(f.atividade, p.ids[1]!),
    });
    expect(encerrada.status()).toBe(409);
    expect((await encerrada.json()).tipo).toBe("ObraEncerrada");
    expect((await page.request.get(rota, { headers: p.headers })).ok()).toBe(true);
  } finally {
    await contexto.close();
  }
});
test("RNF-PES-01: PostgreSQL rejeita sobreposição mesmo fora do protocolo da aplicação", async ({
  page,
}) => {
  const f = await prepararManutencao(page),
    p = await pessoas(page, f.token);
  const a = bancoManutencao(),
    b = bancoManutencao();
  await a.connect();
  await b.connect();
  const sql =
    "INSERT INTO alocacao_pessoa(id,codigo,obra_codigo,atividade_id,pessoa_id,inicio,fim,diaria_snapshot,chave_comando,impressao,autor_id) VALUES ($1,$2,$3,$4,$5,'2027-01-04','2027-01-08',123.45,$6,$7,$8)";
  const valores = () => {
    const id = randomUUID();
    return [
      id,
      `PES-ALO-${id}`,
      f.obra,
      f.atividade,
      p.ids[0],
      randomUUID(),
      "0".repeat(64),
      f.usuarioId,
    ];
  };
  try {
    await a.query("BEGIN");
    await a.query(sql, valores());
    await b.query("BEGIN");
    const segunda = b.query(sql, valores()).then(
      () => null,
      (e: unknown) => e,
    );
    await a.query("COMMIT");
    const erro = await segunda;
    expect(erro).toMatchObject({ code: "23P01" });
    await b.query("ROLLBACK");
    expect(
      (await a.query("SELECT id FROM alocacao_pessoa WHERE pessoa_id=$1", [p.ids[0]])).rowCount,
    ).toBe(1);
  } finally {
    await a.query("ROLLBACK");
    await b.query("ROLLBACK");
    await a.end();
    await b.end();
  }
});
