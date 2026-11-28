import { test, expect } from "@playwright/test";
import { performance } from "node:perf_hooks";
import { prepararManutencao, bancoManutencao } from "./apoio-manutencao.ts";

// Capturas de DOM do trace acrescentam trabalho a cada ação em páginas com
// 1.000 itens. Meça sem essa instrumentação; os E2E funcionais mantêm o trace.
test.use({ trace: "off" });

for (const visualizacao of ["lista", "barras"] as const)
  test(`RNF-PEX-01: ${visualizacao} com 1.000 Atividades em dez consultas completas`, async ({
    page,
  }) => {
    test.setTimeout(120000);
    const f = await prepararManutencao(page);
    const b = bancoManutencao();
    await b.connect();
    try {
      await b.query(
        "INSERT INTO atividade(id,obra_codigo,etapa_id,codigo,nome,inicio_planejado,termino_planejado,peso,prioridade,responsavel_id) SELECT gen_random_uuid(),$1,$2,'PEX-ATI-'||lpad(n::text,4,'0'),'Atividade de desempenho '||n,'2027-01-04'::date,'2027-01-08'::date,1,'Normal',$3 FROM generate_series(2,1000) AS serie(n)",
        [f.obra, f.etapa, f.usuarioId],
      );
      await b.query("UPDATE sequencia_atividade SET ultimo=1000 WHERE obra_codigo=$1", [f.obra]);
    } finally {
      await b.end();
    }
    const medicoes: number[] = [];
    for (let i = 0; i < 10; i++) {
      const inicio = performance.now();
      await page.goto(`/execucao?obra=${encodeURIComponent(f.obra)}`);
      if (visualizacao === "barras")
        await page
          .locator('[role="group"][aria-label="Visualização do cronograma"]')
          .getByRole("button", { name: "Barras", exact: true })
          .click();
      await expect(
        page.getByRole("heading", { name: "PEX-ATI-0001 — Escavação", exact: true }),
      ).toBeVisible({ timeout: 6000 });
      await expect(
        page.getByRole("heading", {
          name: "PEX-ATI-1000 — Atividade de desempenho 1000",
          exact: true,
        }),
      ).toBeVisible({ timeout: 6000 });
      await expect(
        page.locator(visualizacao === "lista" ? 'li[id^="execucao-"]' : 'li[id^="barra-"]'),
      ).toHaveCount(1000);
      medicoes.push(performance.now() - inicio);
    }
    const ordenadas = [...medicoes].sort((a, b) => a - b);
    const p90 = ordenadas[Math.ceil(ordenadas.length * 0.9) - 1]!;
    const max = Math.max(...medicoes);
    await test.info().attach(`cronograma-1000-${visualizacao}.json`, {
      contentType: "application/json",
      body: JSON.stringify(
        {
          visualizacao,
          obra: f.obra,
          atividades: 1000,
          amostras: 10,
          incluiPrimeiraNavegacao: true,
          medicoesMs: medicoes,
          p90Ms: p90,
          maxMs: max,
          limitesMs: { p90: 3000, max: 6000 },
          escopo:
            "Referência local: navegação autenticada até primeira e última Atividade renderizadas. Não substitui homologação com carga concorrente.",
        },
        null,
        2,
      ),
    });
    expect(
      p90,
      "90% das consultas devem exibir o cronograma em até 3 segundos",
    ).toBeLessThanOrEqual(3000);
    expect(
      max,
      "Todas as consultas devem exibir o cronograma em até 6 segundos",
    ).toBeLessThanOrEqual(6000);
  });
