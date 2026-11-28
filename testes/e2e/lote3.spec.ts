import { dataDeHoje } from "../../src/compartilhado/data.ts";
import { randomUUID, randomInt } from "node:crypto";
import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { prepararManutencao, bancoManutencao } from "./apoio-manutencao.ts";
test.setTimeout(60000);
const pdf = Buffer.from("%PDF-1.7\nDocumento de ensaio\n%%EOF");
async function preparar(page: Page) {
  const f = await prepararManutencao(page),
    deposito = randomUUID(),
    material = randomUUID(),
    fornecedor = randomUUID(),
    db = bancoManutencao();
  await db.connect();
  try {
    await db.query("INSERT INTO deposito(id,obra_codigo,nome) VALUES($1,$2,'Inventário E2E')", [
      deposito,
      f.obra,
    ]);
    await db.query(
      "INSERT INTO material(id,codigo_interno,descricao_padronizada,descricao_normalizada,unidade_estoque,categoria) VALUES($1,$2,$3,$3,'kg','Insumos')",
      [material, material.slice(0, 20), `Insumo ${material}`],
    );
    await db.query(
      "INSERT INTO fornecedor(id,nome,tipo_pessoa,documento) VALUES($1,'Transportador E2E','JURIDICA',$2)",
      [fornecedor, fornecedor.replaceAll("-", "").slice(0, 14)],
    );
  } finally {
    await db.end();
  }
  const headers = { authorization: `Bearer ${f.token}` },
    base = `http://127.0.0.1:3000/api/materiais/obras/${f.obra}/inventario`,
    operacional = `http://127.0.0.1:3000/api/controle/obras/${f.obra}/operacional`;
  const e = await page.request.post("http://127.0.0.1:3000/api/materiais/entradas", {
    headers,
    data: { obraCodigo: f.obra, depositoId: deposito, materialId: material, quantidade: 10 },
  });
  expect(e.ok(), await e.text()).toBe(true);
  return { ...f, deposito, material, fornecedor, headers, base, operacional };
}
async function medicao(page: Page, f: Awaited<ReturnType<typeof preparar>>) {
  const base = `http://127.0.0.1:3000/api/controle/obras/${f.obra}`;
  const a = await page.request.post(base + "/andamentos", {
    headers: f.headers,
    data: {
      chaveComando: randomUUID(),
      atividadeId: f.atividade,
      versao: 1,
      novoProgresso: 100,
      dataReferencia: "2027-01-08",
      terminoReal: "2027-01-08",
    },
  });
  expect(a.ok(), await a.text()).toBe(true);
  const chaveComando = randomUUID(),
    e = await page.request.post(base + `/medicoes/preparacoes/${chaveComando}/evidencias`, {
      headers: f.headers,
      multipart: {
        chaveComando: randomUUID(),
        arquivo: { name: "servico.pdf", mimeType: "application/pdf", buffer: pdf },
      },
    });
  expect(e.ok(), await e.text()).toBe(true);
  const r = await page.request.post(base + "/medicoes", {
    headers: f.headers,
    data: {
      chaveComando,
      atividadeId: f.atividade,
      valorCentavos: 12345,
      categoria: "Serviços",
      evidencias: [(await e.json()).id],
    },
  });
  expect(r.ok(), await r.text()).toBe(true);
  return (await r.json()) as { id: string; codigo: string };
}
test("MAT-04/05/06: solicita e aprova pela tela, consulta saldo e histórico após recarregar", async ({
  page,
}) => {
  const f = await preparar(page);
  await page.getByRole("link", { name: "Estoque e inventário", exact: true }).click();
  await page
    .getByRole("combobox", { name: "Obra do inventário", exact: true })
    .selectOption(f.obra);
  await page
    .getByRole("combobox", { name: "Depósito do inventário", exact: true })
    .selectOption(f.deposito);
  await page
    .getByRole("combobox", { name: "Material do inventário", exact: true })
    .selectOption(f.material);
  await page.getByLabel("Saldo físico contado").fill("8.125");
  await page.getByLabel("Justificativa ou observação").fill("Contagem conferida");
  await page.getByRole("button", { name: "Confirmar operação de inventário" }).click();
  await expect(page.getByRole("status")).toHaveText("Operação registrada.");
  let q = await page.request.get(f.base, { headers: f.headers });
  let b = await q.json();
  expect(b.saldos[0].fisico).toBe("10.0000");
  const ajuste = b.ajustes[0];
  const grupo = page.getByRole("group", { name: `Decidir ajuste ${ajuste.id}`, exact: true });
  await grupo.getByLabel("Motivo da decisão").fill("Contagem aprovada");
  await grupo.getByRole("button", { name: "Confirmar decisão de ajuste" }).click();
  await expect(page.getByText("8.1250", { exact: true }).first()).toBeVisible();
  await page.reload();
  await page
    .getByRole("combobox", { name: "Obra do inventário", exact: true })
    .selectOption(f.obra);
  await expect(page.getByRole("heading", { name: "Histórico de movimentações" })).toBeVisible();
  expect((await new AxeBuilder({ page }).include("main").analyze()).violations).toEqual([]);
  q = await page.request.get(f.base, { headers: f.headers });
  b = await q.json();
  expect(b.saldos[0].fisico).toBe("8.1250");
  expect(b.ajustes[0].situacao).toBe("Aprovado");
  expect(b.historico.some((m: { tipo: string }) => m.tipo === "Ajuste")).toBe(true);
});
test("MAT-05: contagem antiga não sobrescreve entrada posterior", async ({ page }) => {
  const f = await preparar(page),
    d = {
      chaveComando: randomUUID(),
      depositoId: f.deposito,
      materialId: f.material,
      saldoContado: "8",
      justificativa: "Contagem antiga",
    };
  const a = await page.request.post(f.base + "/ajustes", { headers: f.headers, data: d });
  expect(a.ok()).toBe(true);
  const id = (await a.json()).id;
  const e = await page.request.post("http://127.0.0.1:3000/api/materiais/entradas", {
    headers: f.headers,
    data: { obraCodigo: f.obra, depositoId: f.deposito, materialId: f.material, quantidade: 1 },
  });
  expect(e.ok()).toBe(true);
  const r = await page.request.post(f.base + `/ajustes/${id}/decisao`, {
    headers: f.headers,
    data: { versao: 1, decisao: "Aprovado", justificativa: "Conferido" },
  });
  expect(r.status()).toBe(409);
  expect((await r.json()).tipo).toBe("SaldoAlterado");
  const b = await (await page.request.get(f.base, { headers: f.headers })).json();
  expect(b.saldos[0].fisico).toBe("11.0000");
  expect(b.ajustes[0].situacao).toBe("Pendente");
});
test("MAT-02: saída fracionária pela tela deixa pendência financeira durável e atende reserva", async ({
  page,
}) => {
  const f = await preparar(page);
  const r = await page.request.post(
    `http://127.0.0.1:3000/api/materiais/obras/${f.obra}/reservas`,
    {
      headers: f.headers,
      data: {
        chaveComando: randomUUID(),
        depositoId: f.deposito,
        materialId: f.material,
        atividadeId: f.atividade,
        quantidade: "2.125",
        validade: "2099-01-01",
      },
    },
  );
  expect(r.ok()).toBe(true);
  const reserva = (await r.json()).reserva;
  await page.getByRole("link", { name: "Estoque e inventário", exact: true }).click();
  await page
    .getByRole("combobox", { name: "Obra do inventário", exact: true })
    .selectOption(f.obra);
  await page
    .getByRole("combobox", { name: "Tipo de operação", exact: true })
    .selectOption("saidas");
  await page
    .getByRole("combobox", { name: "Depósito do inventário", exact: true })
    .selectOption(f.deposito);
  await page
    .getByRole("combobox", { name: "Material do inventário", exact: true })
    .selectOption(f.material);
  await page.getByLabel("Quantidade de saída").fill("1.125");
  await page
    .getByRole("combobox", { name: "Atividade da saída", exact: true })
    .selectOption(f.atividade);
  await page
    .getByRole("combobox", { name: "Reserva da saída", exact: true })
    .selectOption(reserva.id);
  await page.getByRole("button", { name: "Confirmar operação de inventário" }).click();
  await expect(page.getByRole("status")).toHaveText(
    "Saída registrada; valoração financeira pendente.",
  );
  const db = bancoManutencao();
  await db.connect();
  try {
    expect(
      (
        await db.query(
          "SELECT quantidade_atendida::text,situacao FROM reserva_material WHERE id=$1",
          [reserva.id],
        )
      ).rows[0],
    ).toMatchObject({ quantidade_atendida: "1.1250", situacao: "Parcialmente atendida" });
    expect(
      (
        await db.query(
          "SELECT quantidade::text,situacao FROM entrega_saida_material WHERE obra_codigo=$1",
          [f.obra],
        )
      ).rows,
    ).toEqual([{ quantidade: "1.1250", situacao: "Pendente de valoração" }]);
  } finally {
    await db.end();
  }
});
test("MAT-02: saídas concorrentes e replay não permitem saldo negativo nem duplicam entrega", async ({
  page,
}) => {
  const f = await preparar(page),
    d = {
      chaveComando: randomUUID(),
      depositoId: f.deposito,
      materialId: f.material,
      atividadeId: f.atividade,
      quantidade: "7",
    };
  const e = { ...d, chaveComando: randomUUID() };
  const r = await Promise.all(
    [d, e].map((data) => page.request.post(f.base + "/saidas", { headers: f.headers, data })),
  );
  expect(r.map((a) => a.status()).sort()).toEqual([201, 409]);
  const vencedor = r[0]!.ok() ? d : e;
  expect(
    (await page.request.post(f.base + "/saidas", { headers: f.headers, data: vencedor })).ok(),
  ).toBe(true);
  const b = await (await page.request.get(f.base, { headers: f.headers })).json();
  expect(b.saldos[0].fisico).toBe("3.0000");
  expect(b.historico.filter((m: { tipo: string }) => m.tipo === "Saida")).toHaveLength(1);
});
test("CTL-03: aprovação pela tela cria custo realizado uma única vez", async ({ page }) => {
  const f = await preparar(page),
    m = await medicao(page, f);
  await page.getByRole("link", { name: "Medições", exact: true }).click();
  await page.getByRole("combobox", { name: "Obra da medição", exact: true }).selectOption(f.obra);
  const g = page.getByRole("group", { name: `Decidir ${m.codigo}`, exact: true });
  await g.getByRole("button", { name: "Confirmar decisão de medição" }).click();
  await expect(page.getByRole("heading", { name: `${m.codigo} — Aprovada` })).toBeVisible();
  const db = bancoManutencao();
  await db.connect();
  try {
    expect(
      (
        await db.query(
          "SELECT valor::text,atividade_id,situacao FROM custo WHERE chave_origem=$1",
          [`medicao:${m.id}:aprovacao`],
        )
      ).rows,
    ).toEqual([{ valor: "123.45", atividade_id: f.atividade, situacao: "Realizado" }]);
    expect(
      (await db.query("SELECT situacao FROM historico_decisao_medicao WHERE medicao_id=$1", [m.id]))
        .rows,
    ).toEqual([{ situacao: "Aprovada" }]);
  } finally {
    await db.end();
  }
  expect((await new AxeBuilder({ page }).include("main").analyze()).violations).toEqual([]);
});
test("CTL-03: reprovação grava impedimento e ocorrência vinculada atomicamente", async ({
  page,
}) => {
  const f = await preparar(page),
    m = await medicao(page, f),
    data = {
      chaveComando: randomUUID(),
      versao: 1,
      decisao: "Reprovada",
      justificativa: "Refazer serviço",
    };
  const r = await page.request.post(f.operacional + `/medicoes/${m.id}/decisao`, {
    headers: f.headers,
    data,
  });
  expect(r.ok(), await r.text()).toBe(true);
  expect(
    (
      await page.request.post(f.operacional + `/medicoes/${m.id}/decisao`, {
        headers: f.headers,
        data,
      })
    ).ok(),
  ).toBe(true);
  const db = bancoManutencao();
  await db.connect();
  try {
    const h = (
      await db.query("SELECT ocorrencia_id FROM historico_decisao_medicao WHERE medicao_id=$1", [
        m.id,
      ])
    ).rows;
    expect(h).toHaveLength(1);
    expect(h[0].ocorrencia_id).toBeTruthy();
    expect(
      (await db.query("SELECT categoria FROM ocorrencia WHERE id=$1", [h[0].ocorrencia_id])).rows[0]
        .categoria,
    ).toBe("Técnico/Projeto");
    expect(
      (await db.query("SELECT * FROM impedimento_controle WHERE obra_codigo=$1", [f.obra]))
        .rowCount,
    ).toBe(1);
  } finally {
    await db.end();
  }
});
test("CTL-03: complementação com novo PDF retorna medição à fila sem duplicar", async ({
  page,
}) => {
  const f = await preparar(page),
    m = await medicao(page, f);
  const r = await page.request.post(f.operacional + `/medicoes/${m.id}/decisao`, {
    headers: f.headers,
    data: {
      chaveComando: randomUUID(),
      versao: 1,
      decisao: "Complementação solicitada",
      justificativa: "Anexar detalhe",
    },
  });
  expect(r.ok()).toBe(true);
  const chaveComando = randomUUID(),
    e = await page.request.post(
      `http://127.0.0.1:3000/api/controle/obras/${f.obra}/medicoes/preparacoes/${chaveComando}/evidencias`,
      {
        headers: f.headers,
        multipart: {
          chaveComando: randomUUID(),
          arquivo: { name: "detalhe.pdf", mimeType: "application/pdf", buffer: pdf },
        },
      },
    );
  expect(e.ok()).toBe(true);
  const data = { chaveComando, versao: 2, evidencias: [(await e.json()).id] };
  for (let i = 0; i < 2; i++)
    expect(
      (
        await page.request.post(f.operacional + `/medicoes/${m.id}/complementacao`, {
          headers: f.headers,
          data,
        })
      ).ok(),
    ).toBe(true);
  const db = bancoManutencao();
  await db.connect();
  try {
    expect(
      (await db.query("SELECT situacao,versao FROM medicao WHERE id=$1", [m.id])).rows[0],
    ).toEqual({ situacao: "Aguardando decisão", versao: 3 });
    expect((await db.query("SELECT id FROM evidencia WHERE medicao_id=$1", [m.id])).rowCount).toBe(
      2,
    );
  } finally {
    await db.end();
  }
});
test("CTL-04/06: resíduo com MTR, transições e painel pela tela", async ({ page }) => {
  const f = await preparar(page);
  await page.getByRole("link", { name: "Controle", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Controle operacional", exact: true, level: 1 }),
  ).toBeVisible();
  await page.getByRole("combobox", { name: "Obra", exact: true }).selectOption(f.obra);
  await expect(page.getByRole("combobox", { name: "Obra", exact: true })).toHaveValue(f.obra);
  await page
    .getByRole("combobox", { name: "Origem do resíduo", exact: true })
    .selectOption(`atividade:${f.atividade}`);
  await page.getByLabel("Quantidade de resíduo").fill("2.125");
  await page.getByLabel("Exige transporte externo").check();
  await page
    .getByRole("combobox", { name: "Transportador", exact: true })
    .selectOption(f.fornecedor);
  await page
    .getByLabel("MTR em PDF")
    .setInputFiles({ name: "mtr.pdf", mimeType: "application/pdf", buffer: pdf });
  await page.getByRole("button", { name: "Registrar resíduo", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Resíduo atualizado." })).toBeVisible();
  const q = await (await page.request.get(f.operacional, { headers: f.headers })).json();
  const residuo = q.residuos[0];
  await page.getByRole("button", { name: `Avançar situação de ${residuo.codigo}` }).click();
  await expect(
    page.getByText(`${residuo.codigo} — Classe II A — 2.1250 kg — Reciclagem — Em transporte`, {
      exact: false,
    }),
  ).toBeVisible();
  await page.getByRole("button", { name: `Avançar situação de ${residuo.codigo}` }).click();
  await expect(
    page.getByRole("button", { name: `Avançar situação de ${residuo.codigo}` }),
  ).toHaveCount(0);
  const e = q.evidencias[0];
  const download = await page.request.get(f.operacional + `/evidencias/${e.id}`, {
    headers: f.headers,
  });
  expect(download.ok()).toBe(true);
  expect(await download.body()).toEqual(pdf);
  expect((await new AxeBuilder({ page }).include("main").analyze()).violations).toEqual([]);
});
test("FER-01: cadastro locado usa item de pedido aprovado de Equipamentos", async ({ page }) => {
  const f = await preparar(page),
    base = `http://127.0.0.1:3000/api/obras/${f.obra}/compras/pedidos`,
    r = await page.request.post(base, {
      headers: f.headers,
      data: {
        chaveComando: randomUUID(),
        fornecedorId: f.fornecedor,
        categoria: "Equipamentos",
        prazoEntrega: "2099-01-01",
        itens: [
          {
            descricaoServico: "Locação de betoneira",
            quantidade: "1",
            unidade: "un",
            precoUnitario: "100",
          },
        ],
      },
    });
  expect(r.ok(), await r.text()).toBe(true);
  const p = (await r.json()).pedido,
    data = {
      tipo: "equipamento",
      origem: "locado",
      descricao: "Betoneira locada E2E",
      categoria: "Maquinas",
      identificacao: randomUUID(),
      itemPedidoId: p.itens[0].id,
    };
  expect(
    (
      await page.request.post("http://127.0.0.1:3000/api/ferramentas/itens", {
        headers: f.headers,
        data,
      })
    ).status(),
  ).toBe(400);
  const a = await page.request.post(base + `/${p.id}/aprovacao`, {
    headers: f.headers,
    data: { versao: p.versao },
  });
  expect(a.ok(), await a.text()).toBe(true);
  const ok = await page.request.post("http://127.0.0.1:3000/api/ferramentas/itens", {
    headers: f.headers,
    data,
  });
  expect(ok.ok(), await ok.text()).toBe(true);
  const id = (await ok.json()).id,
    db = bancoManutencao();
  await db.connect();
  try {
    expect(
      (await db.query("SELECT item_pedido_id FROM item_maquinario WHERE id=$1", [id])).rows[0]
        .item_pedido_id,
    ).toBe(p.itens[0].id);
  } finally {
    await db.end();
  }
});

test("PES-02/RF-PES-06: conclui alocação real e não duplica custo no replay", async ({ page }) => {
  const f = await preparar(page),
    tag = randomUUID().slice(0, 8),
    digitos = String(randomInt(100000000, 999999999)).split("").map(Number);
  for (const n of [9, 10])
    digitos.push(((digitos.reduce((s, v, i) => s + v * (n + 1 - i), 0) * 10) % 11) % 10);
  const funcao = await page.request.post("/api/pessoas/funcao", {
    headers: f.headers,
    data: { dados: { nome: `Função conclusão ${tag}`, ativo: true } },
  });
  expect(funcao.ok()).toBe(true);
  const pessoa = await page.request.post("/api/pessoas/pessoa", {
    headers: f.headers,
    data: {
      dados: {
        nome: `Pessoa conclusão ${tag}`,
        cpf: digitos.join(""),
        funcaoId: (await funcao.json()).id,
        diariaCentavos: 10050,
        ativo: true,
        qualificacoes: [],
      },
    },
  });
  expect(pessoa.ok(), await pessoa.text()).toBe(true);
  const a = await page.request.post(`/api/pessoas/obras/${f.obra}/alocacoes`, {
    headers: f.headers,
    data: {
      chaveComando: randomUUID(),
      atividadeId: f.atividade,
      pessoaId: (await pessoa.json()).id,
      inicio: "2026-11-01",
      fim: "2026-11-03",
    },
  });
  expect(a.ok(), await a.text()).toBe(true);
  const id = (await a.json()).ids[0];
  const pessoaId = (await pessoa.json()).id;
  const hoje = dataDeHoje();
  const amanha = new Date(Date.parse(`${hoje}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);
  const recusadas: string[] = [];
  for (const dia of [hoje, amanha]) {
    const futura = await page.request.post(`/api/pessoas/obras/${f.obra}/alocacoes`, {
      headers: f.headers,
      data: {
        chaveComando: randomUUID(),
        atividadeId: f.atividade,
        pessoaId,
        inicio: dia,
        fim: dia,
      },
    });
    expect(futura.ok(), await futura.text()).toBe(true);
    const futuroId = (await futura.json()).ids[0];
    recusadas.push(futuroId);
    const recusada = await page.request.post(
      `/api/pessoas/obras/${f.obra}/conclusoes/${futuroId}`,
      { headers: f.headers },
    );
    expect(recusada.status()).toBe(409);
    expect((await recusada.json()).tipo).toBe("PeriodoNaoConcluido");
  }
  await page.getByRole("link", { name: "Alocações", exact: true }).click();
  await page.getByRole("combobox", { name: "Obra da alocação", exact: true }).selectOption(f.obra);
  await page.getByRole("button", { name: `Concluir alocação ${id}`, exact: true }).click();
  await expect(
    page
      .getByRole("status")
      .filter({ hasText: "Alocação concluída com custo realizado registrado." }),
  ).toBeVisible();
  expect(
    (
      await page.request.post(`/api/pessoas/obras/${f.obra}/conclusoes/${id}`, {
        headers: f.headers,
      })
    ).ok(),
  ).toBe(true);
  const db = bancoManutencao();
  await db.connect();
  try {
    expect(
      (
        await db.query("SELECT valor::text,origem FROM custo WHERE chave_origem=$1", [
          `alocacao:Pessoas:${id}:conclusao`,
        ])
      ).rows,
    ).toEqual([{ valor: "301.50", origem: "Pessoas" }]);
    expect(
      (await db.query("SELECT concluida_em FROM alocacao_pessoa WHERE id=$1", [id])).rows[0]
        .concluida_em,
    ).toBeTruthy();
    expect(
      (await db.query("SELECT count(*)::int AS n FROM custo WHERE obra_codigo=$1", [f.obra]))
        .rows[0].n,
    ).toBe(1);
    expect(
      (
        await db.query("SELECT concluida_em FROM alocacao_pessoa WHERE id=ANY($1::uuid[])", [
          recusadas,
        ])
      ).rows,
    ).toEqual([{ concluida_em: null }, { concluida_em: null }]);
  } finally {
    await db.end();
  }
});
