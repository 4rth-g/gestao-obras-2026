import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { bancoManutencao, prepararManutencao } from "./apoio-manutencao.ts";

test("UC-CTL-05 grava andamento e progresso atomicamente e recusa versão antiga", async ({
  page,
}) => {
  const f = await prepararManutencao(page);
  const url = `http://127.0.0.1:3000/api/controle/obras/${f.obra}/andamentos`;
  const headers = { authorization: `Bearer ${f.token}` };
  const dados = {
    chaveComando: randomUUID(),
    atividadeId: f.atividade,
    versao: 1,
    novoProgresso: 60,
    dataReferencia: "2027-01-05",
    observacao: "Trabalho registrado no campo",
  };
  const primeira = await page.request.post(url, { headers, data: dados });
  expect(primeira.status()).toBe(201);
  const resultado = await primeira.json();
  expect(resultado.tipo).toBe("Registrado");
  const repetida = await page.request.post(url, { headers, data: dados });
  expect(await repetida.json()).toEqual(resultado);
  const invalida = await page.request.post(url, {
    headers,
    data: { ...dados, chaveComando: randomUUID(), novoProgresso: 70 },
  });
  expect(invalida.status()).toBe(409);
  expect((await invalida.json()).tipo).toBe("Conflito");
  const banco = bancoManutencao();
  await banco.connect();
  try {
    const registros = await banco.query(
      "SELECT observacao FROM andamento_controle WHERE obra_codigo=$1",
      [f.obra],
    );
    expect(registros.rows).toEqual([{ observacao: dados.observacao }]);
    const atividade = await banco.query(
      "SELECT progresso::text, versao FROM atividade WHERE id=$1",
      [f.atividade],
    );
    expect(atividade.rows[0]).toMatchObject({ progresso: "60.00", versao: 2 });
    const eventos = await banco.query(
      "SELECT id FROM evento_controle_planejamento WHERE obra_codigo=$1",
      [f.obra],
    );
    expect(eventos.rowCount).toBe(1);
  } finally {
    await banco.end();
  }
  await page.getByRole("link", { name: "Controle", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Controle operacional", exact: true }),
  ).toBeVisible();
  await page.getByRole("combobox", { name: "Obra", exact: true }).selectOption(f.obra);
  await expect(page.getByText(/Escavação \(60%\)/)).toBeVisible();
});

test("UC-CTL-05: formulário registra conclusão e redução com justificativa", async ({ page }) => {
  const f = await prepararManutencao(page);
  await page.getByRole("link", { name: "Controle", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Controle operacional" })).toBeVisible();
  await page.getByRole("combobox", { name: "Obra", exact: true }).selectOption(f.obra);
  const item = page.getByRole("listitem").filter({ hasText: "PEX-ATI-0001 — Escavação" });
  await item.getByRole("button", { name: "Registrar andamento" }).click();
  await page.getByLabel("Novo progresso (%)").fill("100");
  await page.getByLabel("Data de referência").fill("2027-01-08");
  await page.getByLabel("Data real de término").fill("2027-01-08");
  await page.getByLabel("Observação").fill("Serviço concluído no canteiro");
  await page.getByRole("button", { name: "Registrar", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Andamento registrado.");
  await expect(item).toContainText("100%");
  await item.getByRole("button", { name: "Registrar andamento" }).click();
  await page.getByLabel("Novo progresso (%)").fill("20");
  await page.getByLabel("Data de referência").fill("2027-01-09");
  await page.getByRole("button", { name: "Registrar", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Não foi possível registrar");
  await expect(page.getByLabel("Novo progresso (%)")).toHaveValue("20");
  await page.getByLabel(/Justificativa/).fill("Correção após vistoria técnica");
  await page.getByLabel("Observação").fill("Reabertura para correção");
  await page.getByRole("button", { name: "Registrar", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Andamento registrado.");
  await page.reload();
  await page.getByRole("combobox", { name: "Obra", exact: true }).selectOption(f.obra);
  await expect(
    page.getByRole("listitem").filter({ hasText: "PEX-ATI-0001 — Escavação" }),
  ).toContainText("20%");
  const banco = bancoManutencao();
  await banco.connect();
  try {
    const estado = await banco.query(
      "SELECT progresso::text, versao, termino_real::text FROM atividade WHERE id=$1",
      [f.atividade],
    );
    expect(estado.rows[0]).toEqual({ progresso: "20.00", versao: 3, termino_real: null });
    const historico = await banco.query(
      "SELECT progresso::text, observacao FROM andamento_controle WHERE obra_codigo=$1 ORDER BY andamento_controle.progresso DESC",
      [f.obra],
    );
    expect(historico.rows).toEqual([
      { progresso: "100.00", observacao: "Serviço concluído no canteiro" },
      { progresso: "20.00", observacao: "Reabertura para correção" },
    ]);
  } finally {
    await banco.end();
  }
});

test("UC-CTL-05: perfis operacionais e rollback ao rejeitar progresso", async ({
  page,
  browser,
}) => {
  const f = await prepararManutencao(page);
  const contexto = await browser.newContext({ locale: "pt-BR" });
  const p = await contexto.newPage();
  try {
    await p.goto(new URL("/", page.url()).href);
    await p.getByRole("button", { name: "Entrar" }).click();
    await p.locator("#username").fill("padrao.dev");
    await p.locator("#password").fill("senha-dev");
    await p.locator("#kc-login").click();
    await expect(p.getByRole("button", { name: "Sair" })).toBeVisible();
    const s = await p.evaluate(() => {
      const k = Object.keys(sessionStorage).find((k) => k.startsWith("oidc.user:"));
      if (!k) throw new Error("Sessão ausente");
      return JSON.parse(sessionStorage.getItem(k) ?? "{}") as {
        profile: { sub: string };
        access_token: string;
      };
    });
    const banco = bancoManutencao();
    await banco.connect();
    const vinculo = randomUUID();
    const url = `http://127.0.0.1:3000/api/controle/obras/${f.obra}/andamentos`;
    const headers = { authorization: `Bearer ${s.access_token}` };
    const dados = {
      chaveComando: randomUUID(),
      atividadeId: f.atividade,
      versao: 1,
      novoProgresso: 60,
      dataReferencia: "2027-01-05",
    };
    try {
      await banco.query(
        "INSERT INTO vinculo_obra(id,obra_codigo,usuario_id,papel) VALUES ($1,$2,$3,'Integrante da equipe')",
        [vinculo, f.obra, s.profile.sub],
      );
      // Vínculo por si só não permite atualizar atividade de outra pessoa.
      expect((await p.request.post(url, { headers, data: dados })).status()).toBe(403);
      await banco.query("UPDATE atividade SET responsavel_id=$1 WHERE id=$2", [
        s.profile.sub,
        f.atividade,
      ]);
      expect((await p.request.post(url, { headers, data: dados })).status()).toBe(201);
      // O fato é inserido antes da validação de Planejamento; erro deve reverter os dois lados.
      const recusada = { ...dados, chaveComando: randomUUID(), versao: 2, novoProgresso: 10 };
      expect((await p.request.post(url, { headers, data: recusada })).status()).toBe(400);
      expect(
        (
          await banco.query("SELECT id FROM andamento_controle WHERE chave_comando=$1", [
            recusada.chaveComando,
          ])
        ).rowCount,
      ).toBe(0);
      expect(
        (
          await banco.query("SELECT progresso::text, versao FROM atividade WHERE id=$1", [
            f.atividade,
          ])
        ).rows[0],
      ).toEqual({ progresso: "60.00", versao: 2 });
      await banco.query("UPDATE vinculo_obra SET papel='Responsável técnico' WHERE id=$1", [
        vinculo,
      ]);
      expect(
        (
          await p.request.post(url, {
            headers,
            data: { ...dados, chaveComando: randomUUID(), versao: 2, novoProgresso: 70 },
          })
        ).status(),
      ).toBe(201);
      await banco.query("UPDATE vinculo_obra SET revogado_em=now() WHERE id=$1", [vinculo]);
      expect(
        (
          await p.request.post(url, {
            headers,
            data: { ...dados, chaveComando: randomUUID(), versao: 3, novoProgresso: 80 },
          })
        ).status(),
      ).toBe(403);
      expect(
        (
          await banco.query(
            "SELECT count(*)::int AS total FROM andamento_controle WHERE obra_codigo=$1",
            [f.obra],
          )
        ).rows[0].total,
      ).toBe(2);
    } finally {
      await banco.end();
    }
  } finally {
    await contexto.close();
  }
});
