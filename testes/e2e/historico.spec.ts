import { test, expect, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { prepararManutencao, bancoManutencao } from "./apoio-manutencao.ts";
const raiz = "http://127.0.0.1:3000/api/planejamento";
async function abrir(page: Page, obra: string) {
  await page.getByRole("link", { name: "Histórico", exact: true }).click();
  await page.getByLabel("Obra do histórico", { exact: true }).selectOption(obra);
  await expect(page.getByRole("region", { name: "Histórico do plano", exact: true })).toBeVisible();
}
async function consultar(page: Page, obra: string, token: string, antesDe?: string) {
  const r = await page.request.get(
    `${raiz}/obras/${obra}/historico${antesDe ? `?antesDe=${antesDe}` : ""}`,
    { headers: { authorization: `Bearer ${token}` } },
  );
  expect(r.status()).toBe(200);
  return (await r.json()) as {
    registros: {
      id: string;
      acao: string;
      autorId: string;
      campos: { nome: string; antes: string; depois: string }[];
    }[];
    proximaPagina: string | null;
  };
}
test("Histórico geral mostra cadastro, edição e exclusão preservados após recarregar", async ({
  page,
}) => {
  const f = await prepararManutencao(page);
  const headers = { authorization: `Bearer ${f.token}` };
  const dados = {
    nome: "Etapa auditada",
    ordem: 4,
    peso: 1,
    inicioPlanejado: "2027-01-04",
    terminoPlanejado: "2027-02-26",
  };
  const criada = await page.request.post(`${raiz}/obras/${f.obra}/etapas`, {
    headers,
    data: dados,
  });
  expect(criada.status()).toBe(201);
  const etapa = ((await criada.json()) as { etapa: { id: string } }).etapa;
  expect(
    (
      await page.request.patch(`${raiz}/obras/${f.obra}/etapas/${etapa.id}`, {
        headers,
        data: { ...dados, nome: "Etapa revisada para auditoria", versao: 1 },
      })
    ).status(),
  ).toBe(200);
  expect(
    (
      await page.request.delete(`${raiz}/obras/${f.obra}/etapas/${etapa.id}`, {
        headers,
        data: { versao: 2 },
      })
    ).status(),
  ).toBe(200);
  const r = await consultar(page, f.obra, f.token);
  expect(r.registros).toHaveLength(3);
  expect(r.registros.every((x) => x.autorId === f.usuarioId)).toBe(true);
  expect(r.registros.find((x) => x.acao === "Etapa alterada")?.campos).toContainEqual({
    nome: "Nome",
    antes: "Etapa auditada",
    depois: "Etapa revisada para auditoria",
  });
  await abrir(page, f.obra);
  await expect(page.getByRole("article")).toHaveCount(3);
  const edicao = page
    .getByRole("article")
    .filter({ has: page.getByRole("heading", { name: "Etapa alterada", exact: true }) });
  await expect(edicao.getByRole("cell", { name: "Etapa auditada", exact: true })).toBeVisible();
  await expect(
    edicao.getByRole("cell", { name: "Etapa revisada para auditoria", exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(page.getByRole("article")).toHaveCount(3);
  for (const metodo of ["post", "patch", "delete"] as const)
    expect(
      (
        await page.request[metodo](`${raiz}/obras/${f.obra}/historico`, {
          headers,
          data: { acao: "Alteração indevida" },
        })
      ).status(),
    ).toBe(404);
  expect(
    (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze()).violations,
  ).toEqual([]);
});
test("Paginação não perde microssegundos nem duplica horários iguais e rejeita cursor de outra Obra", async ({
  page,
}) => {
  const f = await prepararManutencao(page);
  const b = bancoManutencao();
  await b.connect();
  const novo = randomUUID(),
    estrangeiro = randomUUID(),
    outra = `HP-${Date.now()}`;
  try {
    await b.query(
      "INSERT INTO historico_plano(id,obra_codigo,autor_id,instante,acao,dados) SELECT gen_random_uuid(),$1,$2,'2027-01-04T10:00:00.123456Z'::timestamptz-((n/20)*interval '1 microsecond'),'Etapa alterada',jsonb_build_object('antes',jsonb_build_object('nome','Anterior '||n),'depois',jsonb_build_object('nome','Revisão '||n)) FROM generate_series(1,55) AS serie(n)",
      [f.obra, f.usuarioId],
    );
    const primeira = await consultar(page, f.obra, f.token);
    expect(primeira.registros).toHaveLength(50);
    expect(primeira.proximaPagina).not.toBeNull();
    await b.query(
      "INSERT INTO historico_plano(id,obra_codigo,autor_id,instante,acao,dados) VALUES ($1,$2,$3,'2028-01-01','Etapa alterada','{\"depois\":{\"nome\":\"Registro recém-incluído\"}}')",
      [novo, f.obra, f.usuarioId],
    );
    const segunda = await consultar(page, f.obra, f.token, primeira.proximaPagina!);
    expect(segunda.registros).toHaveLength(5);
    expect(segunda.proximaPagina).toBeNull();
    const ids = [...primeira.registros, ...segunda.registros].map((x) => x.id);
    expect(new Set(ids).size).toBe(55);
    expect(ids).not.toContain(novo);
    await b.query(
      "INSERT INTO obra(codigo,nome,tipo,cidade,uf,inicio_previsto,termino_previsto) VALUES ($1,'Outra Obra','residencial','Aracaju','SE','2027-01-01','2027-12-31')",
      [outra],
    );
    await b.query(
      "INSERT INTO historico_plano(id,obra_codigo,autor_id,instante,acao,dados) VALUES ($1,$2,$3,now(),'Etapa cadastrada','{}')",
      [estrangeiro, outra, f.usuarioId],
    );
    expect(
      (
        await page.request.get(`${raiz}/obras/${f.obra}/historico?antesDe=${estrangeiro}`, {
          headers: { authorization: `Bearer ${f.token}` },
        })
      ).status(),
    ).toBe(400);
  } finally {
    await b.end();
  }
  await abrir(page, f.obra);
  await expect(page.getByRole("article")).toHaveCount(50);
  await page.getByRole("button", { name: "Registros mais antigos", exact: true }).click();
  await expect(page.getByRole("article")).toHaveCount(6);
  await expect(
    page.getByRole("button", { name: "Registros mais antigos", exact: true }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "Atualizar histórico", exact: true }).click();
  await expect(page.getByRole("article")).toHaveCount(50);
  await expect(page.getByText("Item: Registro recém-incluído", { exact: true })).toBeVisible();
});
test("Técnico Padrão consulta histórico, Integrante e Cliente não recebem registros", async ({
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
    const s = await p.evaluate(() => {
      const k = Object.keys(sessionStorage).find((k) => k.startsWith("oidc.user:"));
      return JSON.parse(sessionStorage.getItem(k!)!) as {
        profile: { sub: string };
        access_token: string;
      };
    });
    const vinculo = randomUUID();
    const b = bancoManutencao();
    await b.connect();
    try {
      await b.query(
        "INSERT INTO vinculo_obra(id,obra_codigo,usuario_id,papel) VALUES ($1,$2,$3,'Integrante da equipe')",
        [vinculo, f.obra, s.profile.sub],
      );
      await b.query(
        "INSERT INTO historico_plano(id,obra_codigo,autor_id,instante,acao,dados) VALUES ($1,$2,$3,now(),'Etapa cadastrada','{\"nome\":\"Registro para consulta técnica\"}')",
        [randomUUID(), f.obra, f.usuarioId],
      );
    } finally {
      await b.end();
    }
    const headers = { authorization: `Bearer ${s.access_token}` };
    for (const papel of ["Integrante da equipe", "Cliente", "Responsável técnico"]) {
      const banco = bancoManutencao();
      await banco.connect();
      try {
        await banco.query("UPDATE vinculo_obra SET papel=$1 WHERE id=$2", [papel, vinculo]);
      } finally {
        await banco.end();
      }
      const r = await p.request.get(`${raiz}/obras/${f.obra}/historico`, { headers });
      expect(r.status()).toBe(papel === "Responsável técnico" ? 200 : 403);
      const obras = (await (
        await p.request.get(`${raiz}/historico/obras`, { headers })
      ).json()) as { obras: { codigo: string }[] };
      expect(obras.obras.some((o) => o.codigo === f.obra)).toBe(papel === "Responsável técnico");
    }
    await abrir(p, f.obra);
    await expect(
      p.getByText("Item: Registro para consulta técnica", { exact: true }),
    ).toBeVisible();
    const fechado = bancoManutencao();
    await fechado.connect();
    try {
      await fechado.query("UPDATE obra SET situacao='Concluída' WHERE codigo=$1", [f.obra]);
    } finally {
      await fechado.end();
    }
    expect((await p.request.get(`${raiz}/obras/${f.obra}/historico`, { headers })).status()).toBe(
      200,
    );
  } finally {
    await contexto.close();
  }
});
test("Registro legado preserva o original e não expõe objetos técnicos na resposta", async ({
  page,
}) => {
  const f = await prepararManutencao(page);
  const b = bancoManutencao();
  await b.connect();
  try {
    await b.query(
      "INSERT INTO historico_plano(id,obra_codigo,autor_id,instante,acao,dados) VALUES ($1,$2,$3,now(),'Operação legada',$4::jsonb)",
      [
        randomUUID(),
        f.obra,
        f.usuarioId,
        JSON.stringify({
          nome: "Registro legado preservado",
          campoTecnico: { conteudo: "valor técnico de teste" },
        }),
      ],
    );
  } finally {
    await b.end();
  }
  const r = await page.request.get(`${raiz}/obras/${f.obra}/historico`, {
    headers: { authorization: `Bearer ${f.token}` },
  });
  expect(r.status()).toBe(200);
  const corpo = await r.json();
  expect(corpo.registros[0].dadosNaoApresentados).toBe(true);
  expect(JSON.stringify(corpo)).not.toContain("valor técnico de teste");
  await abrir(page, f.obra);
  await expect(
    page.getByText(/Este registro contém informações de formato anterior/),
  ).toBeVisible();
  await expect(page.getByText("Item: Registro legado preservado", { exact: true })).toBeVisible();
});
