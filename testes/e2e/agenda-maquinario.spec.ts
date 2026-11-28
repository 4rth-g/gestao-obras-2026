import { randomUUID } from "node:crypto";
import { gerarCpfTeste } from "./apoio-dados.ts";
import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { prepararManutencao, bancoManutencao } from "./apoio-manutencao.ts";
test.setTimeout(60000);

async function preparar(page: Page) {
  const f = await prepararManutencao(page),
    headers = { authorization: `Bearer ${f.token}` };
  const r = await page.request.post("http://127.0.0.1:3000/api/ferramentas/itens", {
    headers,
    data: {
      tipo: "equipamento",
      origem: "proprio",
      descricao: "Equipamento E2E",
      categoria: "Obra",
      identificacao: randomUUID(),
      diaria: 12.35,
    },
  });
  expect(r.ok(), await r.text()).toBe(true);
  return {
    ...f,
    headers,
    item: (await r.json()).id as string,
    base: `http://127.0.0.1:3000/api/ferramentas/obras/${f.obra}/agenda`,
  };
}
const dados = (f: { item: string; atividade: string }) => ({
  chaveComando: randomUUID(),
  itemId: f.item,
  atividadeId: f.atividade,
  inicio: "2027-01-04",
  fim: "2027-01-08",
});
test("FER-02/03: reserva e substitui por alocação na tela, preserva histórico e diária", async ({
  page,
}) => {
  const f = await preparar(page);
  await page.getByRole("link", { name: "Agenda de maquinário", exact: true }).click();
  await page
    .getByRole("combobox", { name: "Obra da agenda de maquinário", exact: true })
    .selectOption(f.obra);
  await page.getByRole("combobox", { name: "Item da agenda", exact: true }).selectOption(f.item);
  await page
    .getByRole("combobox", { name: "Atividade do maquinário", exact: true })
    .selectOption(f.atividade);
  await page.getByLabel("Início do uso do item").fill("2027-01-04");
  await page.getByLabel("Fim do uso do item").fill("2027-01-08");
  await page.getByRole("button", { name: "Confirmar reserva do item" }).click();
  await expect(page.getByRole("status")).toContainText("Reserva RFI-");
  await page
    .getByRole("combobox", { name: "Operação da agenda", exact: true })
    .selectOption("Alocação");
  await page.getByRole("button", { name: "Confirmar alocação do item" }).click();
  await expect(page.getByRole("status")).toContainText("Alocação AFI-");
  const db = bancoManutencao();
  await db.connect();
  try {
    const a = (
      await db.query(
        "SELECT tipo,situacao,diaria_snapshot::text FROM agenda_item_maquinario WHERE item_id=$1 ORDER BY tipo",
        [f.item],
      )
    ).rows;
    expect(a).toEqual([
      { tipo: "Alocação", situacao: "Ativa", diaria_snapshot: "12.35" },
      { tipo: "Reserva", situacao: "Substituída", diaria_snapshot: null },
    ]);
    expect(
      (await db.query("SELECT * FROM historico_item_maquinario WHERE item_id=$1", [f.item]))
        .rowCount,
    ).toBe(3);
    expect(
      (await db.query("SELECT * FROM alocacao_pessoa WHERE obra_codigo=$1", [f.obra])).rowCount,
    ).toBe(0);
  } finally {
    await db.end();
  }
  expect((await new AxeBuilder({ page }).include("main").analyze()).violations).toEqual([]);
});
test("FER-02/03: concorrência entre obras protege a agenda global do mesmo item", async ({
  page,
}) => {
  const f = await preparar(page),
    outra = `FA-${Date.now()}`,
    atividade = randomUUID(),
    etapa = randomUUID();
  const db = bancoManutencao();
  await db.connect();
  try {
    await db.query(
      "INSERT INTO obra(codigo,nome,tipo,cidade,uf,inicio_previsto,termino_previsto) VALUES($1,'Outra agenda','residencial','Aracaju','SE','2027-01-01','2027-12-31')",
      [outra],
    );
    await db.query(
      "INSERT INTO etapa(id,obra_codigo,codigo,nome,nome_normalizado,ordem,peso,inicio_planejado,termino_planejado) VALUES($1,$2,'PEX-ETA-001','Etapa','etapa',1,1,'2027-01-01','2027-12-31')",
      [etapa, outra],
    );
    await db.query(
      "INSERT INTO atividade(id,obra_codigo,etapa_id,codigo,nome,inicio_planejado,termino_planejado,peso,prioridade,responsavel_id) VALUES($1,$2,$3,'PEX-ATI-0001','Atividade','2027-01-01','2027-12-31',1,'Normal',$4)",
      [atividade, outra, etapa, f.usuarioId],
    );
  } finally {
    await db.end();
  }
  const a = dados(f),
    b = { ...dados(f), atividadeId: atividade };
  const resultados = await Promise.all([
    page.request.post(`${f.base}/reservas`, { headers: f.headers, data: a }),
    page.request.post(`http://127.0.0.1:3000/api/ferramentas/obras/${outra}/agenda/reservas`, {
      headers: f.headers,
      data: b,
    }),
  ]);
  expect(resultados.map((r) => r.status()).sort()).toEqual([201, 409]);
});
test("FER-03: qualificações e agenda reais de Pessoas são verificadas sem criar alocação de Pessoa", async ({
  page,
}) => {
  const f = await preparar(page),
    funcao = randomUUID(),
    pessoa = randomUUID(),
    qualificacao = randomUUID(),
    outraAtividade = randomUUID();
  const db = bancoManutencao();
  await db.connect();
  try {
    await db.query("INSERT INTO funcao(id,nome) VALUES($1,$2)", [funcao, `Operador E2E ${funcao}`]);
    await db.query("INSERT INTO pessoa(id,funcao_id,diaria) VALUES($1,$2,10)", [pessoa, funcao]);
    await db.query(
      "INSERT INTO pessoa_identidade(pessoa_id,nome,cpf) VALUES($1,'Operador qualificado',$2)",
      [pessoa, gerarCpfTeste()],
    );
    await db.query(
      "INSERT INTO qualificacao(id,pessoa_id,tipo,validade) VALUES($1,$2,'NR-10','2027-01-07')",
      [qualificacao, pessoa],
    );
    await db.query(
      "INSERT INTO qualificacao_exigida_item(item_id,qualificacao_id) VALUES($1,'NR-10')",
      [f.item],
    );
    await db.query(
      "INSERT INTO atividade(id,obra_codigo,etapa_id,codigo,nome,inicio_planejado,termino_planejado,peso,prioridade,responsavel_id) VALUES($1,$2,$3,'PEX-ATI-9999','Outra atividade','2027-01-04','2027-01-08',1,'Normal',$4)",
      [outraAtividade, f.obra, f.etapa, f.usuarioId],
    );
  } finally {
    await db.end();
  }
  const d = { ...dados(f), operadorId: pessoa };
  const vencida = await page.request.post(`${f.base}/alocacoes`, { headers: f.headers, data: d });
  expect(vencida.status()).toBe(400);
  expect((await vencida.json()).tipo).toBe("QualificacoesAusentes");
  const ajustes = bancoManutencao();
  await ajustes.connect();
  try {
    await ajustes.query("UPDATE qualificacao SET validade='2027-01-08' WHERE id=$1", [
      qualificacao,
    ]);
    await ajustes.query(
      "INSERT INTO alocacao_pessoa(id,codigo,obra_codigo,atividade_id,pessoa_id,inicio,fim,diaria_snapshot,chave_comando,impressao,autor_id) VALUES($1,$2,$3,$4,$5,'2027-01-04','2027-01-08',10,$6,$7,$8)",
      [
        randomUUID(),
        `AL-${randomUUID()}`,
        f.obra,
        outraAtividade,
        pessoa,
        randomUUID(),
        "0".repeat(64),
        f.usuarioId,
      ],
    );
  } finally {
    await ajustes.end();
  }
  const conflito = await page.request.post(`${f.base}/alocacoes`, { headers: f.headers, data: d });
  expect(conflito.status()).toBe(400);
  expect((await conflito.json()).tipo).toBe("OperadorIndisponivel");
  // A alocação de Pessoa é histórica e imutável. O cenário positivo pede
  // o item para a atividade em que o operador já está alocado.
  const aceito = await page.request.post(`${f.base}/alocacoes`, {
    headers: f.headers,
    data: { ...d, atividadeId: outraAtividade },
  });
  expect(aceito.ok(), await aceito.text()).toBe(true);
  const fim = bancoManutencao();
  await fim.connect();
  try {
    expect(
      (await fim.query("SELECT * FROM alocacao_pessoa WHERE pessoa_id=$1", [pessoa])).rowCount,
    ).toBe(1);
  } finally {
    await fim.end();
  }
});

test("FER-04/05: retirada e devolução pela tela registram custo real uma única vez", async ({
  page,
}) => {
  const f = await preparar(page),
    hoje = new Date().toISOString().slice(0, 10);
  const criacao = await page.request.post(`${f.base}/alocacoes`, {
    headers: f.headers,
    data: { ...dados(f), inicio: hoje, fim: hoje },
  });
  expect(criacao.ok(), await criacao.text()).toBe(true);
  const a = (await criacao.json()).operacao;
  const retirada = { chaveComando: randomUUID(), versao: 1 };
  expect(
    (
      await page.request.post(`${f.base}/${a.id}/retirada`, { headers: f.headers, data: retirada })
    ).ok(),
  ).toBe(true);
  await page.getByRole("link", { name: "Agenda de maquinário", exact: true }).click();
  await page
    .getByRole("combobox", { name: "Obra da agenda de maquinário", exact: true })
    .selectOption(f.obra);
  await page.getByRole("combobox", { name: "Item da agenda", exact: true }).selectOption(f.item);
  const requisicao = page.waitForRequest(
    (r) => r.method() === "POST" && r.url().endsWith(`/${a.id}/devolucao`),
  );
  await page
    .getByRole("button", { name: `Registrar devolução de ${a.codigo}`, exact: true })
    .click();
  const comando = (await requisicao).postDataJSON();
  await expect(page.getByRole("status")).toHaveText("Movimento de maquinário registrado.");
  expect(
    (
      await page.request.post(`${f.base}/${a.id}/devolucao`, { headers: f.headers, data: comando })
    ).ok(),
  ).toBe(true);
  const db = bancoManutencao();
  await db.connect();
  try {
    const registro = (await db.query("SELECT * FROM agenda_item_maquinario WHERE id=$1", [a.id]))
      .rows[0];
    expect(registro.situacao).toBe("Concluída");
    expect(registro.dias_cobrados).toBe(1);
    expect(registro.retirada_em).not.toBeNull();
    expect(registro.devolvida_em).not.toBeNull();
    expect(
      (
        await db.query("SELECT valor::text,origem,categoria FROM custo WHERE chave_origem=$1", [
          `alocacao:Ferramentas:${a.id}:conclusao`,
        ])
      ).rows,
    ).toEqual([{ valor: "12.35", origem: "Ferramentas", categoria: "Equipamentos" }]);
    expect(
      (await db.query("SELECT * FROM historico_item_maquinario WHERE item_id=$1", [f.item]))
        .rowCount,
    ).toBe(3);
  } finally {
    await db.end();
  }
});
test("FER-06: manutenção prevalece sobre alocação e encerramento libera retirada", async ({
  page,
}) => {
  const f = await preparar(page),
    hoje = new Date().toISOString().slice(0, 10);
  const aloc = await page.request.post(`${f.base}/alocacoes`, {
    headers: f.headers,
    data: { ...dados(f), inicio: hoje, fim: hoje },
  });
  expect(aloc.ok()).toBe(true);
  const a = (await aloc.json()).operacao;
  const bloquear = await page.request.post(`${f.base}/bloqueios`, {
    headers: f.headers,
    data: {
      chaveComando: randomUUID(),
      itemId: f.item,
      inicio: hoje,
      fim: hoje,
      natureza: "Manutenção",
      motivo: "Revisão preventiva",
    },
  });
  expect(bloquear.ok(), await bloquear.text()).toBe(true);
  const b = (await bloquear.json()).operacao;
  const leitura = await page.request.get(`${f.base}?itemId=${f.item}`, { headers: f.headers });
  expect((await leitura.json()).itens.find((i: { id: string }) => i.id === f.item).situacao).toBe(
    "Em manutenção",
  );
  expect(
    (
      await page.request.post(`${f.base}/${a.id}/retirada`, {
        headers: f.headers,
        data: { chaveComando: randomUUID(), versao: 1 },
      })
    ).status(),
  ).toBe(409);
  expect(
    (
      await page.request.post(`${f.base}/${b.id}/encerramento-bloqueio`, {
        headers: f.headers,
        data: { chaveComando: randomUUID(), versao: 1 },
      })
    ).ok(),
  ).toBe(true);
  expect(
    (
      await page.request.post(`${f.base}/${a.id}/retirada`, {
        headers: f.headers,
        data: { chaveComando: randomUUID(), versao: 1 },
      })
    ).ok(),
  ).toBe(true);
  const db = bancoManutencao();
  await db.connect();
  try {
    expect(
      (await db.query("SELECT situacao FROM agenda_item_maquinario WHERE id=$1", [b.id])).rows[0]
        .situacao,
    ).toBe("Concluída");
    expect(
      (await db.query("SELECT * FROM historico_item_maquinario WHERE agenda_id=$1", [b.id]))
        .rowCount,
    ).toBe(2);
  } finally {
    await db.end();
  }
});
test("FER-05: falha financeira reverte devolução e comando para permitir nova tentativa", async ({
  page,
}) => {
  const f = await preparar(page),
    hoje = new Date().toISOString().slice(0, 10),
    r = await page.request.post(`${f.base}/alocacoes`, {
      headers: f.headers,
      data: { ...dados(f), inicio: hoje, fim: hoje },
    });
  expect(r.ok()).toBe(true);
  const a = (await r.json()).operacao;
  expect(
    (
      await page.request.post(`${f.base}/${a.id}/retirada`, {
        headers: f.headers,
        data: { chaveComando: randomUUID(), versao: 1 },
      })
    ).ok(),
  ).toBe(true);
  const db = bancoManutencao();
  await db.connect();
  const sufixo = randomUUID().replaceAll("-", ""),
    comando = { chaveComando: randomUUID(), versao: 2 };
  try {
    await db.query(
      `CREATE FUNCTION falhar_devolucao_${sufixo}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.chave_origem='alocacao:Ferramentas:${a.id}:conclusao' THEN RAISE EXCEPTION 'Falha financeira simulada'; END IF; RETURN NEW; END $$`,
    );
    await db.query(
      `CREATE TRIGGER falhar_devolucao_${sufixo} BEFORE INSERT ON custo FOR EACH ROW EXECUTE FUNCTION falhar_devolucao_${sufixo}()`,
    );
    const resposta = await page.request.post(`${f.base}/${a.id}/devolucao`, {
      headers: f.headers,
      data: comando,
    });
    expect(resposta.status()).toBe(500);
    expect(
      (
        await db.query(
          "SELECT situacao,devolvida_em,versao FROM agenda_item_maquinario WHERE id=$1",
          [a.id],
        )
      ).rows[0],
    ).toEqual({ situacao: "Ativa", devolvida_em: null, versao: 2 });
    expect(
      (
        await db.query("SELECT * FROM comando_movimento_item WHERE chave=$1", [
          comando.chaveComando,
        ])
      ).rowCount,
    ).toBe(0);
  } finally {
    await db.query(`DROP TRIGGER IF EXISTS falhar_devolucao_${sufixo} ON custo`);
    await db.query(`DROP FUNCTION IF EXISTS falhar_devolucao_${sufixo}()`);
    await db.end();
  }
  expect(
    (
      await page.request.post(`${f.base}/${a.id}/devolucao`, { headers: f.headers, data: comando })
    ).ok(),
  ).toBe(true);
});
