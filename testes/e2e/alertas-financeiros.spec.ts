import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { prepararManutencao, bancoManutencao } from "./apoio-manutencao.ts";

test("CTL → ORC: pendência, rollback da confirmação e reenvio concorrente produzem alerta único sem custo", async ({
  page,
}) => {
  const f = await prepararManutencao(page),
    headers = { authorization: `Bearer ${f.token}` };
  const api = `/api/controle/obras/${f.obra}/ocorrencias`;
  const panorama = `/api/obras/${f.obra}/orcamento/panorama`;
  const db = bancoManutencao();
  await db.connect();
  const nome = `teste_alerta_${randomUUID().replaceAll("-", "")}`;
  try {
    await db.query(
      `CREATE FUNCTION ${nome}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Falha financeira controlada'; END; $$`,
    );
    await db.query(
      `CREATE TRIGGER ${nome} BEFORE INSERT ON alerta_financeiro_controle FOR EACH ROW WHEN (NEW.obra_codigo='${f.obra}') EXECUTE FUNCTION ${nome}()`,
    );
    const dados = {
      chaveComando: randomUUID(),
      atividadeId: f.atividade,
      categoria: "Financeira",
      gravidade: "Alta",
      descricao: "Impacto financeiro estimado da ocorrência",
      impactoDias: 0,
      impactoCentavos: 12345,
      indisponibilidadePessoal: false,
    };
    const origem = await page.request.post(api, { headers, data: dados });
    expect(origem.status()).toBe(201);
    const o = await origem.json();
    expect(
      (
        await db.query("SELECT destino,entregue FROM entrega_ocorrencia WHERE ocorrencia_id=$1", [
          o.id,
        ])
      ).rows,
    ).toEqual([{ destino: "Orçamento", entregue: false }]);
    expect(
      (
        await db.query(
          "SELECT count(*)::int AS n FROM alerta_financeiro_controle WHERE obra_codigo=$1",
          [f.obra],
        )
      ).rows[0].n,
    ).toBe(0);
    // O alerta e a confirmação devem ser revertidos juntos no savepoint.
    await db.query(
      `CREATE TRIGGER ${nome}_confirmacao BEFORE UPDATE ON entrega_ocorrencia FOR EACH ROW WHEN (NEW.obra_codigo='${f.obra}' AND NEW.destino='Orçamento' AND NEW.entregue) EXECUTE FUNCTION ${nome}()`,
    );
    await db.query(`DROP TRIGGER ${nome} ON alerta_financeiro_controle`);
    const tentativa = await page.request.post(`${api}/${o.id}/repasses`, { headers, data: {} });
    expect(tentativa.status()).toBe(201);
    expect((await tentativa.json()).pendentes).toBe(1);
    expect(
      (
        await db.query(
          "SELECT count(*)::int AS n FROM alerta_financeiro_controle WHERE obra_codigo=$1",
          [f.obra],
        )
      ).rows[0].n,
    ).toBe(0);
    await db.query(`DROP TRIGGER ${nome}_confirmacao ON entrega_ocorrencia`);
    const reenvios = await Promise.all(
      [1, 2].map(() => page.request.post(`${api}/${o.id}/repasses`, { headers, data: {} })),
    );
    for (const r of reenvios) {
      expect(r.status()).toBe(201);
      expect((await r.json()).pendentes).toBe(0);
    }
    expect(
      (
        await db.query(
          "SELECT ocorrencia_id,estimativa_centavos::text FROM alerta_financeiro_controle WHERE obra_codigo=$1",
          [f.obra],
        )
      ).rows,
    ).toEqual([{ ocorrencia_id: o.id, estimativa_centavos: "12345" }]);
    expect(
      (await db.query("SELECT count(*)::int AS n FROM custo WHERE obra_codigo=$1", [f.obra]))
        .rows[0].n,
    ).toBe(0);
    expect((await page.request.post(api, { headers, data: dados })).status()).toBe(201);
    expect(
      (
        await page.request.post(api, { headers, data: { ...dados, impactoCentavos: 12346 } })
      ).status(),
    ).toBe(409);
    const r = await page.request.get(panorama, { headers });
    expect(r.ok()).toBe(true);
    const p = await r.json();
    expect(p.alertas).toHaveLength(1);
    expect(p.totais.realizadoCentavos).toBe(0);
    expect(p.totais.comprometidoCentavos).toBe(0);
    await expect(
      db.query("UPDATE alerta_financeiro_controle SET mensagem='Alterada' WHERE ocorrencia_id=$1", [
        o.id,
      ]),
    ).rejects.toThrow();
    await page.getByRole("link", { name: "Panorama financeiro", exact: true }).click();
    await page.getByLabel("Obra do panorama financeiro").selectOption(f.obra);
    const alertas = page.getByRole("region", { name: "Alertas financeiros de ocorrências" });
    await expect(alertas.getByRole("listitem")).toHaveCount(1);
    await expect(alertas).toContainText("123,45");
    await expect(alertas).toContainText(o.codigo);
    await page.reload();
    await page.getByLabel("Obra do panorama financeiro").selectOption(f.obra);
    await expect(alertas.getByRole("listitem")).toHaveCount(1);
    expect((await new AxeBuilder({ page }).include("main").analyze()).violations).toEqual([]);
  } finally {
    await db.query(`DROP TRIGGER IF EXISTS ${nome} ON alerta_financeiro_controle`);
    await db.query(`DROP TRIGGER IF EXISTS ${nome}_confirmacao ON entrega_ocorrencia`);
    await db.query(`DROP FUNCTION IF EXISTS ${nome}()`);
    await db.end();
  }
});
