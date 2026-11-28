import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { prepararManutencao, bancoManutencao } from "./apoio-manutencao.ts";
const api = "http://127.0.0.1:3000/api";
test.setTimeout(60000);
type Impedimento = {
  atividadeId: string;
  recurso: { id: string; nome: string };
  tipo: string;
  descricao: string;
  inicio: string;
  termino: string;
};
type Consulta = {
  tipo: string;
  fontes: { origem: string; situacao: string; impedimentos: Impedimento[] }[];
};
async function preparar(page: Page) {
  const f = await prepararManutencao(page),
    headers = { authorization: `Bearer ${f.token}` };
  const deposito = randomUUID(),
    material = randomUUID(),
    db = bancoManutencao();
  await db.connect();
  try {
    await db.query(
      "INSERT INTO deposito(id,obra_codigo,nome) VALUES($1,$2,'Depósito de impedimentos')",
      [deposito, f.obra],
    );
    await db.query(
      "INSERT INTO material(id,codigo_interno,descricao_padronizada,descricao_normalizada,unidade_estoque,categoria) VALUES($1,$2,$3,$3,'kg','Insumos')",
      [material, material.slice(0, 20), `Material de impedimentos ${material}`],
    );
  } finally {
    await db.end();
  }
  const entrada = await page.request.post(`${api}/materiais/entradas`, {
    headers,
    data: { obraCodigo: f.obra, depositoId: deposito, materialId: material, quantidade: 10 },
  });
  expect(entrada.ok(), await entrada.text()).toBe(true);
  const r = await page.request.post(`${api}/materiais/obras/${f.obra}/reservas`, {
    headers,
    data: {
      chaveComando: randomUUID(),
      depositoId: deposito,
      materialId: material,
      atividadeId: f.atividade,
      quantidade: "2",
      validade: "2027-01-06",
    },
  });
  expect(r.ok(), await r.text()).toBe(true);
  const reserva = (await r.json()).reserva;
  const item = await page.request.post(`${api}/ferramentas/itens`, {
    headers,
    data: {
      tipo: "equipamento",
      origem: "proprio",
      descricao: "Betoneira dos impedimentos",
      categoria: "Obra",
      identificacao: randomUUID(),
      diaria: 12.35,
    },
  });
  expect(item.ok(), await item.text()).toBe(true);
  return {
    ...f,
    headers,
    deposito,
    material,
    reserva,
    item: (await item.json()).id as string,
    base: `${api}/ferramentas/obras/${f.obra}/agenda`,
    url: `${api}/planejamento/obras/${f.obra}/impedimentos`,
  };
}
async function consultar(page: Page, f: Awaited<ReturnType<typeof preparar>>) {
  const r = await page.request.get(f.url, { headers: f.headers });
  expect(r.ok(), await r.text()).toBe(true);
  return (await r.json()) as Consulta;
}
async function snapshot(f: Awaited<ReturnType<typeof preparar>>) {
  const db = bancoManutencao();
  await db.connect();
  try {
    return {
      reservas: (
        await db.query("SELECT * FROM reserva_material WHERE obra_codigo=$1 ORDER BY id", [f.obra])
      ).rows,
      estoque: (
        await db.query(
          "SELECT * FROM deposito_material WHERE deposito_id=$1 ORDER BY material_id",
          [f.deposito],
        )
      ).rows,
      agenda: (
        await db.query("SELECT * FROM agenda_item_maquinario WHERE item_id=$1 ORDER BY id", [
          f.item,
        ])
      ).rows,
      atividade: (
        await db.query("SELECT * FROM atividade WHERE obra_codigo=$1 ORDER BY id", [f.obra])
      ).rows,
      movimentos: (
        await db.query("SELECT * FROM movimentacao_material WHERE obra_codigo=$1 ORDER BY id", [
          f.obra,
        ])
      ).rows,
      historicoReserva: (
        await db.query("SELECT * FROM historico_reserva_material WHERE reserva_id=$1 ORDER BY id", [
          f.reserva.id,
        ])
      ).rows,
      historicoItem: (
        await db.query("SELECT * FROM historico_item_maquinario WHERE item_id=$1 ORDER BY id", [
          f.item,
        ])
      ).rows,
    };
  } finally {
    await db.end();
  }
}
test("PEX-06: três fontes reais mostram reserva curta e manutenção sem alterar recursos nem plano", async ({
  page,
}) => {
  const f = await preparar(page);
  const r = await page.request.post(f.base + "/reservas", {
    headers: f.headers,
    data: {
      chaveComando: randomUUID(),
      itemId: f.item,
      atividadeId: f.atividade,
      inicio: "2027-01-04",
      fim: "2027-01-08",
    },
  });
  expect(r.ok(), await r.text()).toBe(true);
  const b = await page.request.post(f.base + "/bloqueios", {
    headers: f.headers,
    data: {
      chaveComando: randomUUID(),
      itemId: f.item,
      natureza: "Manutenção",
      inicio: "2027-01-06",
      fim: "2027-01-07",
    },
  });
  expect(b.ok(), await b.text()).toBe(true);
  const bloqueio = (await b.json()).operacao;
  const antes = await snapshot(f);
  for (let i = 0; i < 2; i++) {
    const q = await consultar(page, f);
    expect(q.fontes.map((f) => f.situacao)).toEqual(["Disponivel", "Disponivel", "Disponivel"]);
    expect(q.fontes[1]!.impedimentos).toEqual([
      expect.objectContaining({
        atividadeId: f.atividade,
        inicio: "2027-01-07",
        termino: "2027-01-08",
        recurso: expect.objectContaining({ id: `${f.material}:${f.deposito}` }),
      }),
    ]);
    expect(q.fontes[2]!.impedimentos).toEqual([
      expect.objectContaining({
        atividadeId: f.atividade,
        inicio: "2027-01-06",
        termino: "2027-01-07",
        descricao: "Item com manutenção no período planejado.",
      }),
    ]);
  }
  await page.getByRole("link", { name: "Execução", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Execução", exact: true, level: 1 }),
  ).toBeVisible();
  await page.getByLabel("Obra da execução", { exact: true }).selectOption(f.obra);
  const painel = page.getByRole("region", { name: "Impedimentos", exact: true });
  await expect(
    painel.getByText("Item com manutenção no período planejado.", { exact: true }),
  ).toBeVisible();
  await expect(
    painel.getByText("Reserva de material válida somente até 2027-01-06.", { exact: true }),
  ).toBeVisible();
  await page.reload();
  await page.getByLabel("Obra da execução", { exact: true }).selectOption(f.obra);
  await expect(
    painel.getByText("Item com manutenção no período planejado.", { exact: true }),
  ).toBeVisible();
  expect(await snapshot(f)).toEqual(antes);
  expect((await new AxeBuilder({ page }).include("main").analyze()).violations).toEqual([]);
  // Somente os comandos oficiais dos produtores resolvem os impedimentos.
  const c = await page.request.post(
    `${api}/materiais/obras/${f.obra}/reservas/${f.reserva.id}/cancelamento`,
    { headers: f.headers, data: { versao: 1 } },
  );
  expect(c.ok(), await c.text()).toBe(true);
  const e = await page.request.post(`${f.base}/${bloqueio.id}/encerramento-bloqueio`, {
    headers: f.headers,
    data: { chaveComando: randomUUID(), versao: 1 },
  });
  expect(e.ok(), await e.text()).toBe(true);
  const resolvido = await consultar(page, f);
  expect(
    resolvido.fontes.every((f) => f.situacao === "Disponivel" && f.impedimentos.length === 0),
  ).toBe(true);
});
test("PEX-06: agenda global detecta conflito fora da reserva própria sem revelar outra Obra", async ({
  page,
}) => {
  const f = await preparar(page);
  const r = await page.request.post(f.base + "/reservas", {
    headers: f.headers,
    data: {
      chaveComando: randomUUID(),
      itemId: f.item,
      atividadeId: f.atividade,
      inicio: "2027-01-04",
      fim: "2027-01-05",
    },
  });
  expect(r.ok(), await r.text()).toBe(true);
  const outra = f.obra + "B",
    etapa = randomUUID(),
    atividade = randomUUID(),
    db = bancoManutencao();
  await db.connect();
  try {
    await db.query(
      "INSERT INTO obra(codigo,nome,tipo,cidade,uf,inicio_previsto,termino_previsto) VALUES($1,'Obra não divulgada','residencial','Aracaju','SE','2027-01-01','2027-12-31')",
      [outra],
    );
    await db.query(
      "INSERT INTO etapa(id,obra_codigo,codigo,nome,nome_normalizado,ordem,peso,inicio_planejado,termino_planejado) VALUES($1,$2,'PEX-ETA-001','Etapa externa','etapa externa',1,1,'2027-01-01','2027-12-31')",
      [etapa, outra],
    );
    await db.query(
      "INSERT INTO atividade(id,obra_codigo,etapa_id,codigo,nome,inicio_planejado,termino_planejado,peso,prioridade,responsavel_id) VALUES($1,$2,$3,'PEX-ATI-0001','Atividade não divulgada','2027-01-04','2027-01-08',1,'Normal',$4)",
      [atividade, outra, etapa, f.usuarioId],
    );
  } finally {
    await db.end();
  }
  const externa = await page.request.post(`${api}/ferramentas/obras/${outra}/agenda/reservas`, {
    headers: f.headers,
    data: {
      chaveComando: randomUUID(),
      itemId: f.item,
      atividadeId: atividade,
      inicio: "2027-01-06",
      fim: "2027-01-08",
    },
  });
  expect(externa.ok(), await externa.text()).toBe(true);
  const q = await consultar(page, f),
    fonte = q.fontes[2]!;
  expect(fonte.situacao).toBe("Disponivel");
  expect(fonte.impedimentos).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        tipo: "Indisponibilidade",
        inicio: "2027-01-06",
        termino: "2027-01-08",
      }),
      expect.objectContaining({ tipo: "Conflito", inicio: "2027-01-06", termino: "2027-01-08" }),
    ]),
  );
  expect(JSON.stringify(fonte)).not.toContain(outra);
  expect(JSON.stringify(fonte)).not.toContain(atividade);
  expect(JSON.stringify(fonte)).not.toContain("não divulgada");
});
