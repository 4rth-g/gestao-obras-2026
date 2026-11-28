import { randomUUID, createHash } from "node:crypto";
import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { prepararManutencao, bancoManutencao } from "./apoio-manutencao.ts";

test.setTimeout(60000);
const pdf = Buffer.from("%PDF-1.7\nEvidência de serviço concluído\n%%EOF");
const api = (obra: string) => `http://127.0.0.1:3000/api/controle/obras/${obra}/medicoes`;
const headers = (token: string) => ({ authorization: `Bearer ${token}` });
async function preparar(page: Page) {
  const f = await prepararManutencao(page);
  const r = await page.request.post(
    `http://127.0.0.1:3000/api/controle/obras/${f.obra}/andamentos`,
    {
      headers: headers(f.token),
      data: {
        chaveComando: randomUUID(),
        atividadeId: f.atividade,
        versao: 1,
        novoProgresso: 100,
        dataReferencia: "2027-01-08",
        terminoReal: "2027-01-08",
      },
    },
  );
  expect(r.ok(), await r.text()).toBe(true);
  return f;
}
async function upload(
  page: Page,
  f: { obra: string; token: string },
  preparacao: string,
  chave = randomUUID(),
) {
  return page.request.post(`${api(f.obra)}/preparacoes/${preparacao}/evidencias`, {
    headers: headers(f.token),
    multipart: {
      chaveComando: chave,
      arquivo: { name: "servico.pdf", mimeType: "application/pdf", buffer: pdf },
    },
  });
}

test("UC-CTL-02: envia evidência antes da confirmação, persiste medição e recupera arquivo após recarregar", async ({
  page,
}) => {
  const f = await preparar(page);
  await page.getByRole("link", { name: "Medições", exact: true }).click();
  await page.getByLabel("Obra da medição", { exact: true }).selectOption(f.obra);
  await page.getByLabel("Atividade concluída").selectOption(f.atividade);
  await page.getByLabel("Valor do serviço (R$)").fill("123,45");
  await page.getByLabel("Categoria de custo", { exact: true }).selectOption("Serviços");
  const inicio = Date.now();
  const inicioEnvio = page.waitForRequest(
    (r) => r.url().includes("/preparacoes/") && r.method() === "POST",
  );
  await page
    .getByLabel("Evidências do serviço")
    .setInputFiles({ name: "servico.pdf", mimeType: "application/pdf", buffer: pdf });
  await inicioEnvio;
  // Amostra funcional, não comprova p95 sob carga do RNF-CTL-01.
  expect(Date.now() - inicio).toBeLessThan(2000);
  await expect(page.getByText("servico.pdf — Enviada", { exact: true })).toBeVisible();
  const db = bancoManutencao();
  await db.connect();
  let evidenciaId: string, codigo: string;
  try {
    expect((await db.query("SELECT id FROM medicao WHERE obra_codigo=$1", [f.obra])).rowCount).toBe(
      0,
    );
    await page.getByRole("button", { name: "Confirmar solicitação de medição" }).click();
    await expect(page.getByRole("status").filter({ hasText: /^Medição MED-/ })).toBeVisible();
    const m = (await db.query("SELECT * FROM medicao WHERE obra_codigo=$1", [f.obra])).rows;
    expect(m).toHaveLength(1);
    codigo = m[0].codigo;
    expect(codigo).toMatch(/^MED-\d{4}-\d{3,}$/);
    expect(m[0]).toMatchObject({
      atividade_id: f.atividade,
      valor: "123.45",
      categoria: "Serviços",
      solicitante_id: f.usuarioId,
      situacao: "Aguardando decisão",
      versao: 1,
      pedido_id: null,
    });
    const e = (await db.query("SELECT * FROM evidencia WHERE medicao_id=$1", [m[0].id])).rows;
    expect(e).toHaveLength(1);
    evidenciaId = e[0].id;
    expect(e[0]).toMatchObject({
      ocorrencia_id: null,
      residuo_id: null,
      mime: "application/pdf",
      hash: createHash("sha256").update(pdf).digest("hex"),
      autor_id: f.usuarioId,
    });
    expect(
      (
        await db.query("SELECT chave FROM referencia_etapa WHERE obra_codigo=$1 AND chave=$2", [
          f.obra,
          `Medicao:${m[0].id}`,
        ])
      ).rowCount,
    ).toBe(1);
  } finally {
    await db.end();
  }
  await page.reload();
  await page.getByLabel("Obra da medição", { exact: true }).selectOption(f.obra);
  await expect(page.getByRole("heading", { name: `${codigo} — Aguardando decisão` })).toBeVisible();
  const r = await page.request.get(`${api(f.obra)}/evidencias/${evidenciaId}`, {
    headers: headers(f.token),
  });
  expect(r.ok()).toBe(true);
  expect(await r.body()).toEqual(pdf);
  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations).toEqual([]);
});

test("UC-CTL-02: reenvio concorrente e resposta perdida não duplicam arquivos nem medição", async ({
  page,
}) => {
  const f = await preparar(page),
    chaveComando = randomUUID(),
    chaveArquivo = randomUUID();
  const [a, b] = await Promise.all([
    upload(page, f, chaveComando, chaveArquivo),
    upload(page, f, chaveComando, chaveArquivo),
  ]);
  expect(a.ok(), await a.text()).toBe(true);
  expect(b.ok(), await b.text()).toBe(true);
  const e = await a.json();
  expect(await b.json()).toEqual(e);
  const data = {
    chaveComando,
    atividadeId: f.atividade,
    valorCentavos: 0,
    categoria: "Mão de obra",
    evidencias: [e.id],
  };
  const [r, s] = await Promise.all(
    [1, 2].map(() => page.request.post(api(f.obra), { headers: headers(f.token), data })),
  );
  expect(r!.ok(), await r!.text()).toBe(true);
  expect(s!.ok(), await s!.text()).toBe(true);
  expect(await r!.json()).toEqual(await s!.json());
  const alterado = await page.request.post(api(f.obra), {
    headers: headers(f.token),
    data: { ...data, valorCentavos: 1 },
  });
  expect(alterado.status()).toBe(409);
  const db = bancoManutencao();
  await db.connect();
  try {
    expect((await db.query("SELECT id FROM medicao WHERE obra_codigo=$1", [f.obra])).rowCount).toBe(
      1,
    );
    expect(
      (
        await db.query(
          "SELECT e.id FROM evidencia e JOIN medicao m ON m.id=e.medicao_id WHERE m.obra_codigo=$1",
          [f.obra],
        )
      ).rowCount,
    ).toBe(1);
  } finally {
    await db.end();
  }
});

test("UC-CTL-02: recusa arquivo inválido, atividade não concluída e pedido não verificável sem criar medição", async ({
  page,
}) => {
  const f = await prepararManutencao(page),
    chaveComando = randomUUID();
  const invalido = await page.request.post(
    `${api(f.obra)}/preparacoes/${chaveComando}/evidencias`,
    {
      headers: headers(f.token),
      multipart: {
        chaveComando: randomUUID(),
        arquivo: { name: "falso.pdf", mimeType: "application/pdf", buffer: Buffer.from("texto") },
      },
    },
  );
  expect(invalido.status()).toBe(400);
  const enviado = await upload(page, f, chaveComando);
  expect(enviado.ok()).toBe(true);
  const data = {
    chaveComando,
    atividadeId: f.atividade,
    valorCentavos: 100,
    categoria: "Serviços",
    evidencias: [(await enviado.json()).id],
  };
  const incompleta = await page.request.post(api(f.obra), { headers: headers(f.token), data });
  expect(incompleta.status()).toBe(400);
  expect((await incompleta.json()).tipo).toBe("ServicoNaoConcluido");
  const fim = await page.request.post(
    `http://127.0.0.1:3000/api/controle/obras/${f.obra}/andamentos`,
    {
      headers: headers(f.token),
      data: {
        chaveComando: randomUUID(),
        atividadeId: f.atividade,
        versao: 1,
        novoProgresso: 100,
        dataReferencia: "2027-01-08",
        terminoReal: "2027-01-08",
      },
    },
  );
  expect(fim.ok()).toBe(true);
  const pedido = await page.request.post(api(f.obra), {
    headers: headers(f.token),
    data: { ...data, pedidoId: randomUUID() },
  });
  expect(pedido.status()).toBe(400);
  expect((await pedido.json()).tipo).toBe("PedidoInvalido");
  const db = bancoManutencao();
  await db.connect();
  try {
    expect((await db.query("SELECT id FROM medicao WHERE obra_codigo=$1", [f.obra])).rowCount).toBe(
      0,
    );
  } finally {
    await db.end();
  }
  // O mesmo comando e as evidências preparadas ainda podem ser confirmados sem pedido.
  expect((await page.request.post(api(f.obra), { headers: headers(f.token), data })).ok()).toBe(
    true,
  );
  const anonimo = await page.request.get(api(f.obra));
  expect(anonimo.status()).toBe(401);
});

test("UC-CTL-02: Integrante Padrão solicita; revogação bloqueia leitura, download e novos registros", async ({
  page,
  browser,
}) => {
  const f = await preparar(page);
  const contexto = await browser.newContext({ locale: "pt-BR" });
  const db = bancoManutencao();
  await db.connect();
  try {
    const p = await contexto.newPage();
    await p.goto("/");
    await p.getByRole("button", { name: "Entrar", exact: true }).click();
    await p.locator("#username").fill("padrao.dev");
    await p.locator("#password").fill("senha-dev");
    await p.locator("#kc-login").click();
    await expect(p.getByRole("button", { name: "Sair", exact: true })).toBeVisible();
    const sessao = await p.evaluate(() => {
      const chave = Object.keys(sessionStorage).find((c) => c.startsWith("oidc.user:"));
      if (!chave) throw new Error("Sessão ausente");
      return JSON.parse(sessionStorage.getItem(chave)!) as {
        access_token: string;
        profile: { sub: string };
      };
    });
    const usuario = { obra: f.obra, token: sessao.access_token },
      h = headers(usuario.token);
    expect((await p.request.get(api(f.obra), { headers: h })).status()).toBe(403);
    const vinculo = randomUUID();
    await db.query(
      "INSERT INTO vinculo_obra(id,obra_codigo,usuario_id,papel) VALUES ($1,$2,$3,'Integrante da equipe')",
      [vinculo, f.obra, sessao.profile.sub],
    );
    const chaveComando = randomUUID();
    const e = await upload(p, usuario, chaveComando);
    expect(e.ok(), await e.text()).toBe(true);
    const evidenciaId = (await e.json()).id;
    const data = {
      chaveComando,
      atividadeId: f.atividade,
      valorCentavos: 100,
      categoria: "Serviços",
      evidencias: [evidenciaId],
    };
    const r = await p.request.post(api(f.obra), { headers: h, data });
    expect(r.ok(), await r.text()).toBe(true);
    expect(
      (await db.query("SELECT solicitante_id FROM medicao WHERE chave_comando=$1", [chaveComando]))
        .rows[0].solicitante_id,
    ).toBe(sessao.profile.sub);
    await db.query("UPDATE vinculo_obra SET revogado_em=CURRENT_TIMESTAMP WHERE id=$1", [vinculo]);
    expect((await p.request.get(api(f.obra), { headers: h })).status()).toBe(403);
    expect(
      (await p.request.get(`${api(f.obra)}/evidencias/${evidenciaId}`, { headers: h })).status(),
    ).toBe(404);
    expect((await p.request.post(api(f.obra), { headers: h, data })).status()).toBe(403);
    await db.query("UPDATE obra SET situacao='Concluída' WHERE codigo=$1", [f.obra]);
    expect((await upload(page, f, randomUUID())).status()).toBe(409);
  } finally {
    await db.end();
    await contexto.close();
  }
});
