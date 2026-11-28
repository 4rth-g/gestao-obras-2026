import { test, expect, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { prepararManutencao, bancoManutencao } from "./apoio-manutencao.ts";
// Cenários completos com múltiplas sessões e operações de tela.
test.setTimeout(60000);
import { entrarPerfil } from "./apoio-perfis.ts";
async function prepararEstoque(page: Page) {
  const f = await prepararManutencao(page),
    deposito = randomUUID(),
    material = randomUUID();
  const db = bancoManutencao();
  await db.connect();
  try {
    await db.query(
      "INSERT INTO deposito(id,obra_codigo,nome) VALUES ($1,$2,'Depósito de perfis')",
      [deposito, f.obra],
    );
    await db.query(
      "INSERT INTO material(id,codigo_interno,descricao_padronizada,descricao_normalizada,unidade_estoque,categoria) VALUES ($1,$3,$2,$2,'kg','Agregados')",
      [material, `Material perfis ${material}`, material.slice(0, 20)],
    );
  } finally {
    await db.end();
  }
  const headers = { authorization: `Bearer ${f.token}` };
  expect(
    (
      await page.request.post("/api/materiais/entradas", {
        headers,
        data: { obraCodigo: f.obra, depositoId: deposito, materialId: material, quantidade: 10 },
      })
    ).ok(),
  ).toBe(true);
  return { ...f, deposito, material, headers, base: `/api/materiais/obras/${f.obra}/inventario` };
}
test("V-02: Cliente vê só totais de Controle, sem evidências ou detalhes; revogação recusa acesso", async ({
  page,
  browser,
}) => {
  const f = await prepararManutencao(page),
    headers = { authorization: `Bearer ${f.token}` },
    base = `/api/controle/obras/${f.obra}`;
  const o = await page.request.post(base + "/ocorrencias", {
    headers,
    data: {
      chaveComando: randomUUID(),
      atividadeId: f.atividade,
      categoria: "Materiais",
      gravidade: "Alta",
      descricao: "Descrição restrita do painel",
      impactoDias: 0,
      impactoCentavos: 12345,
      indisponibilidadePessoal: false,
    },
  });
  expect(o.status()).toBe(201);
  const registro = await o.json();
  const ctx = await browser.newContext({ locale: "pt-BR" });
  const p = await ctx.newPage();
  const db = bancoManutencao();
  await db.connect();
  try {
    const s = await entrarPerfil(p, "padrao.dev"),
      vinculo = randomUUID();
    expect((await p.request.get(base + "/operacional", { headers: s.headers })).status()).toBe(403);
    await db.query(
      "INSERT INTO vinculo_obra(id,obra_codigo,usuario_id,papel) VALUES ($1,$2,$3,'Cliente')",
      [vinculo, f.obra, s.id],
    );
    const r = await p.request.get(base + "/operacional", { headers: s.headers });
    expect(r.status()).toBe(200);
    expect(await r.json()).toEqual({
      tipo: "Sucesso",
      resumido: true,
      resumo: { ocorrenciasAbertas: 1, medicoesAguardando: 0 },
    });
    expect((await p.request.get(base + "/ocorrencias", { headers: s.headers })).status()).toBe(403);
    expect((await p.request.get(base + "/medicoes", { headers: s.headers })).status()).toBe(403);
    const anexo = await page.request.post(`${base}/ocorrencias/${registro.id}/evidencias`, {
      headers,
      multipart: {
        chaveComando: randomUUID(),
        arquivo: {
          name: "prova.pdf",
          mimeType: "application/pdf",
          buffer: Buffer.from("%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n"),
        },
      },
    });
    expect(anexo.status()).toBe(201);
    const evidencias = await (await page.request.get(base + "/ocorrencias", { headers })).json();
    const arquivoUrl = `${base}/ocorrencias/evidencias/${evidencias.evidencias[0].id}`;
    const autorizado = await page.request.get(arquivoUrl, { headers });
    expect(autorizado.status()).toBe(200);
    expect(await autorizado.body()).toEqual(
      Buffer.from("%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n"),
    );
    // O contrato de download oculta existência e conteúdo de usuários sem acesso.
    const recusado = await p.request.get(arquivoUrl, { headers: s.headers });
    expect(recusado.status()).toBe(404);
    expect(recusado.headers()["content-type"]).not.toContain("application/pdf");
    expect(recusado.headers()["content-disposition"]).toBeUndefined();
    const financeiro = await p.request.get(`/api/obras/${f.obra}/orcamento/panorama`, {
      headers: s.headers,
    });
    expect(financeiro.status()).toBe(200);
    const resumo = await financeiro.json();
    expect(resumo.tipo).toBe("ResumoFinanceiro");
    expect(resumo).not.toHaveProperty("alertas");
    expect(
      (
        await p.request.get(`/api/controle/obras/${f.obra}X/operacional`, { headers: s.headers })
      ).status(),
    ).toBe(403);
    await p.getByRole("link", { name: "Controle", exact: true }).click();
    await p.getByLabel("Obra", { exact: true }).selectOption(f.obra);
    await expect(
      p.getByText("Ocorrências abertas: 1. Medições aguardando decisão: 0.", { exact: true }),
    ).toBeVisible();
    await expect(p.getByText("Descrição restrita do painel", { exact: false })).toHaveCount(0);
    await expect(p.getByText(registro.codigo, { exact: false })).toHaveCount(0);
    expect((await new AxeBuilder({ page: p }).include("main").analyze()).violations).toEqual([]);
    await db.query("UPDATE vinculo_obra SET revogado_em=now() WHERE id=$1", [vinculo]);
    expect((await p.request.get(base + "/operacional", { headers: s.headers })).status()).toBe(403);
  } finally {
    await db.end();
    await ctx.close();
  }
});
test("V-03/04: Integrante solicita; Gestor vinculado aprova, reprova e define mínimo pela tela", async ({
  page,
  browser,
}) => {
  const f = await prepararEstoque(page);
  const ci = await browser.newContext({ locale: "pt-BR" }),
    cg = await browser.newContext({ locale: "pt-BR" });
  const p = await ci.newPage(),
    g = await cg.newPage(),
    db = bancoManutencao();
  await db.connect();
  try {
    const i = await entrarPerfil(p, "padrao.dev"),
      gestor = await entrarPerfil(g, "gestor.dev");
    const contar = (saldoContado: string) => ({
      chaveComando: randomUUID(),
      depositoId: f.deposito,
      materialId: f.material,
      saldoContado,
      justificativa: "Contagem física de teste",
    });
    expect((await g.request.get(f.base, { headers: gestor.headers })).status()).toBe(403);
    await db.query(
      "INSERT INTO vinculo_obra(id,obra_codigo,usuario_id,papel) VALUES ($1,$2,$3,'Integrante da equipe'),($4,$2,$5,'Gestor da obra')",
      [randomUUID(), f.obra, i.id, randomUUID(), gestor.id],
    );
    // Mesma conta real, com papéis isolados e depois somados.
    for (const papel of ["Responsável técnico", "Responsável financeiro", "Cliente"]) {
      await db.query(
        "UPDATE vinculo_obra SET papel=$3 WHERE obra_codigo=$1 AND usuario_id=$2 AND revogado_em IS NULL",
        [f.obra, i.id, papel],
      );
      const r = await p.request.get(f.base, { headers: i.headers });
      expect(r.status()).toBe(papel === "Cliente" ? 200 : 403);
      if (papel === "Cliente") {
        expect(
          (
            await p.request.post(f.base + "/ajustes", { headers: i.headers, data: contar("8") })
          ).status(),
        ).toBe(403);
        expect(
          (
            await p.request.post("/api/materiais/entradas", {
              headers: i.headers,
              data: {
                obraCodigo: f.obra,
                depositoId: f.deposito,
                materialId: f.material,
                quantidade: 1,
              },
            })
          ).status(),
        ).toBe(403);
      }
    }
    await db.query(
      "INSERT INTO vinculo_obra(id,obra_codigo,usuario_id,papel) VALUES ($1,$2,$3,'Integrante da equipe')",
      [randomUUID(), f.obra, i.id],
    );
    expect(
      (
        await g.request.post(f.base + "/ajustes", { headers: gestor.headers, data: contar("8") })
      ).status(),
    ).toBe(403);
    await p.getByRole("link", { name: "Estoque e inventário", exact: true }).click();
    await p.getByLabel("Obra do inventário").selectOption(f.obra);
    await p.getByLabel("Depósito do inventário").selectOption(f.deposito);
    await p.getByLabel("Material do inventário").selectOption(f.material);
    await p.getByLabel("Saldo físico contado").fill("8");
    await p.getByLabel("Justificativa ou observação").fill("Contagem do Integrante");
    await p.getByRole("button", { name: "Confirmar operação de inventário" }).click();
    await expect(p.getByRole("status")).toHaveText("Operação registrada.");
    let dados = await (await p.request.get(f.base, { headers: i.headers })).json();
    const ajuste = dados.ajustes[0];
    expect(dados.saldos[0].fisico).toBe("10.0000");
    expect(ajuste.situacao).toBe("Pendente");
    expect(ajuste.solicitanteId).toBe(i.id);
    await p.reload();
    await p.getByLabel("Obra do inventário").selectOption(f.obra);
    await expect(p.getByText("Pendente", { exact: false }).first()).toBeVisible();
    const decisao = { versao: 1, decisao: "Aprovado", justificativa: "Contagem conferida" };
    expect(
      (
        await p.request.post(`${f.base}/ajustes/${ajuste.id}/decisao`, {
          headers: i.headers,
          data: decisao,
        })
      ).status(),
    ).toBe(403);
    const minimo = { depositoId: f.deposito, materialId: f.material, estoqueMinimo: "3" };
    expect(
      (await p.request.post(f.base + "/minimo", { headers: i.headers, data: minimo })).status(),
    ).toBe(403);
    await g.getByRole("link", { name: "Estoque e inventário", exact: true }).click();
    await g.getByLabel("Obra do inventário").selectOption(f.obra);
    let grupo = g.getByRole("group", { name: `Decidir ajuste ${ajuste.id}`, exact: true });
    await grupo.getByLabel("Motivo da decisão").fill("Contagem conferida");
    await grupo.getByRole("button", { name: "Confirmar decisão de ajuste" }).click();
    await expect(g.getByText("8.0000", { exact: true }).first()).toBeVisible();
    const novo = await p.request.post(f.base + "/ajustes", {
      headers: i.headers,
      data: contar("7"),
    });
    expect(novo.status()).toBe(201);
    const reprovado = (await novo.json()).id;
    await g.reload();
    await g.getByLabel("Obra do inventário").selectOption(f.obra);
    grupo = g.getByRole("group", { name: `Decidir ajuste ${reprovado}`, exact: true });
    await grupo.getByRole("combobox", { name: "Decisão", exact: true }).selectOption("Reprovado");
    await grupo.getByLabel("Motivo da decisão").fill("Recontagem necessária");
    await grupo.getByRole("button", { name: "Confirmar decisão de ajuste" }).click();
    await expect(grupo).toHaveCount(0);
    await g.getByLabel("Tipo de operação").selectOption("minimo");
    await g.getByLabel("Depósito do inventário").selectOption(f.deposito);
    await g.getByLabel("Material do inventário").selectOption(f.material);
    await g.getByLabel("Estoque mínimo", { exact: true }).fill("3");
    await g.getByRole("button", { name: "Confirmar operação de inventário" }).click();
    await expect(g.getByRole("status")).toHaveText("Operação registrada.");
    await g.reload();
    await g.getByLabel("Obra do inventário").selectOption(f.obra);
    dados = await (await g.request.get(f.base, { headers: gestor.headers })).json();
    expect(dados.saldos[0]).toMatchObject({ fisico: "8.0000", minimo: "3.0000" });
    expect(dados.ajustes.find((a: { id: string }) => a.id === ajuste.id)).toMatchObject({
      situacao: "Aprovado",
      decisorId: gestor.id,
    });
    expect(dados.ajustes.find((a: { id: string }) => a.id === reprovado)).toMatchObject({
      situacao: "Reprovado",
      decisorId: gestor.id,
    });
    expect((await new AxeBuilder({ page: g }).include("main").analyze()).violations).toEqual([]);
    const antigo = await p.request.post(f.base + "/ajustes", {
      headers: i.headers,
      data: contar("7"),
    });
    expect(antigo.status()).toBe(201);
    const antigoId = (await antigo.json()).id;
    expect(
      (
        await page.request.post("/api/materiais/entradas", {
          headers: f.headers,
          data: {
            obraCodigo: f.obra,
            depositoId: f.deposito,
            materialId: f.material,
            quantidade: 1,
          },
        })
      ).ok(),
    ).toBe(true);
    const obsoleto = await g.request.post(`${f.base}/ajustes/${antigoId}/decisao`, {
      headers: gestor.headers,
      data: decisao,
    });
    expect(obsoleto.status()).toBe(409);
    expect((await obsoleto.json()).tipo).toBe("SaldoAlterado");
    const reserva = await page.request.post(`/api/materiais/obras/${f.obra}/reservas`, {
      headers: f.headers,
      data: {
        chaveComando: randomUUID(),
        depositoId: f.deposito,
        materialId: f.material,
        atividadeId: f.atividade,
        quantidade: "8",
        validade: "2099-01-01",
      },
    });
    expect(reserva.ok(), await reserva.text()).toBe(true);
    const baixo = await p.request.post(f.base + "/ajustes", {
      headers: i.headers,
      data: contar("7"),
    });
    expect(baixo.status()).toBe(201);
    const baixoId = (await baixo.json()).id;
    const bloqueado = await g.request.post(`${f.base}/ajustes/${baixoId}/decisao`, {
      headers: gestor.headers,
      data: decisao,
    });
    expect(bloqueado.status()).toBe(409);
    expect((await bloqueado.json()).tipo).toBe("SaldoReservado");
    const final = await (await g.request.get(f.base, { headers: gestor.headers })).json();
    expect(final.saldos[0]).toMatchObject({ fisico: "9.0000", reservado: "8.0000" });
    expect(
      final.ajustes
        .filter((a: { id: string }) => [antigoId, baixoId].includes(a.id))
        .every((a: { situacao: string }) => a.situacao === "Pendente"),
    ).toBe(true);
  } finally {
    await db.end();
    await ci.close();
    await cg.close();
  }
});
