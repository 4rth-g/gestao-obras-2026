import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  atualizarProgresso,
  calcularIndicadoresPlano,
  calcularProgressoEtapa,
  calcularProgressoObra,
  calcularSituacaoAtividade,
} from "../../src/planejamento/entity/progresso.ts";
import { atividade, autoria, comando, etapa, plano } from "./dados.ts";

describe("Progresso ponderado (RF-PEX-09 e 10)", () => {
  it("pondera atividades e exclui canceladas", () => {
    assert.ok(
      Math.abs(
        calcularProgressoEtapa(etapa(), [
          atividade({ progresso: 100, peso: 1 }),
          atividade({ id: "b", progresso: 0, peso: 3 }),
          atividade({ id: "c", progresso: 100, peso: 100, cancelada: true }),
          atividade({ id: "d", etapaId: "outra", progresso: 100, peso: 100 }),
        ]) - 25,
      ) < 1e-10,
    );
  });
  it("usa pesos das etapas na Obra, sem misturar os pesos das atividades", () => {
    const base = plano({
      etapas: [etapa({ peso: 1 }), etapa({ id: "etapa-2", peso: 3 })],
      atividades: [
        atividade({ progresso: 100, peso: 1000 }),
        atividade({ id: "b", etapaId: "etapa-2", progresso: 0, peso: 1 }),
      ],
    });
    assert.ok(Math.abs(calcularProgressoObra(base) - 25) < 1e-10);
  });
  it("considera progresso zero nas etapas sem atividades válidas", () => {
    assert.equal(calcularProgressoEtapa(etapa(), []), 0);
    assert.equal(calcularProgressoEtapa(etapa(), [atividade({ cancelada: true })]), 0);
    assert.equal(calcularProgressoObra(plano({ etapas: [], atividades: [] })), 0);
  });
  it("não arredonda cedo e não estoura a soma com pesos muito grandes", () => {
    assert.ok(
      Math.abs(
        calcularProgressoEtapa(etapa(), [
          atividade({ peso: 1, progresso: 100 }),
          atividade({ id: "b", peso: 2 }),
        ]) -
          100 / 3,
      ) < 1e-10,
    );
    assert.equal(
      calcularProgressoEtapa(etapa(), [
        atividade({ peso: 1e308, progresso: 100 }),
        atividade({ id: "b", peso: 1e308 }),
      ]),
      50,
    );
    assert.throws(() => calcularProgressoEtapa(etapa(), [atividade({ peso: 0 })]));
  });
});

describe("Situação da Atividade (tabela 59)", () => {
  const hoje = "2026-11-19";
  it("prioriza cancelamento, conclusão e atraso, nesta ordem", () => {
    assert.equal(
      calcularSituacaoAtividade(
        atividade({ progresso: 100, terminoReal: "2026-11-06", cancelada: true }),
        hoje,
      ),
      "Cancelada",
    );
    assert.equal(
      calcularSituacaoAtividade(atividade({ progresso: 100, terminoReal: "2026-11-06" }), hoje),
      "Concluída",
    );
    assert.equal(calcularSituacaoAtividade(atividade({ progresso: 20 }), hoje), "Atrasada");
    assert.equal(calcularSituacaoAtividade(atividade(), hoje), "Atrasada");
  });
  it("não declara atraso no próprio término e distingue atividades não iniciadas", () => {
    assert.equal(
      calcularSituacaoAtividade(atividade({ progresso: 20 }), "2026-11-06"),
      "Em andamento",
    );
    assert.equal(calcularSituacaoAtividade(atividade(), "2026-11-06"), "Não iniciada");
    assert.throws(() => calcularSituacaoAtividade(atividade({ progresso: 100 }), hoje));
  });
  it("fornece indicadores sem contar canceladas como atrasadas", () => {
    const indicadores = calcularIndicadoresPlano(
      plano({
        atividades: [atividade({ progresso: 50 }), atividade({ id: "b", cancelada: true })],
      }),
      hoje,
    );
    assert.deepEqual(indicadores, { progressoGeral: 50, atividadesAtrasadas: 1 });
  });
});

describe("Atualização de progresso (RF-PEX-23 a 28)", () => {
  it("grava primeiro início real e registro anterior/novo sem alterar a entrada", () => {
    const original = Object.freeze(atividade());
    const resultado = atualizarProgresso(original, comando(), autoria);
    assert.equal(resultado.tipo, "Atualizado");
    if (resultado.tipo !== "Atualizado") return;
    assert.equal(resultado.atividade.inicioReal, "2026-11-03");
    assert.equal(resultado.atualizacao.progressoAnterior, 0);
    assert.equal(resultado.atualizacao.novoProgresso, 25);
    assert.equal(resultado.atualizacao.autorId, autoria.autorId);
    assert.equal(original.progresso, 0);
    assert.equal(original.inicioReal, undefined);
  });
  it("preserva o primeiro início em atualizações posteriores, inclusive redução para zero", () => {
    const resultado = atualizarProgresso(
      atividade({ progresso: 20, inicioReal: "2026-11-02" }),
      comando({ novoProgresso: 0, justificativa: "Correção após conferência em campo." }),
      autoria,
    );
    assert.equal(resultado.tipo, "Atualizado");
    if (resultado.tipo === "Atualizado") {
      assert.equal(resultado.atividade.inicioReal, "2026-11-02");
    }
  });
  for (const justificativa of [undefined, "", "curta", " ".repeat(20), "a".repeat(501)]) {
    it(`rejeita redução sem justificativa válida (${justificativa?.length ?? "ausente"})`, () => {
      const resultado = atualizarProgresso(
        atividade({ progresso: 60, inicioReal: "2026-11-02" }),
        comando({ novoProgresso: 20, justificativa }),
        autoria,
      );
      assert.equal(resultado.tipo, "DadosInvalidos");
    });
  }
  for (const novoProgresso of [-1, 101, NaN, Infinity]) {
    it(`rejeita percentual ${novoProgresso}`, () => {
      assert.equal(
        atualizarProgresso(atividade(), comando({ novoProgresso }), autoria).tipo,
        "DadosInvalidos",
      );
    });
  }
  it("exige término real válido ao concluir e recusa término anterior ao início", () => {
    const original = atividade({ progresso: 80, inicioReal: "2026-11-03" });
    assert.equal(
      atualizarProgresso(original, comando({ novoProgresso: 100 }), autoria).tipo,
      "DadosInvalidos",
    );
    assert.equal(
      atualizarProgresso(
        original,
        comando({ novoProgresso: 100, terminoReal: "2026-02-30" }),
        autoria,
      ).tipo,
      "DadosInvalidos",
    );
    assert.equal(
      atualizarProgresso(
        original,
        comando({ novoProgresso: 100, terminoReal: "2026-11-02" }),
        autoria,
      ).tipo,
      "DadosInvalidos",
    );
    const resultado = atualizarProgresso(
      original,
      comando({ novoProgresso: 100, terminoReal: "2026-11-06" }),
      autoria,
    );
    assert.equal(resultado.tipo, "Atualizado");
    if (resultado.tipo === "Atualizado") {
      assert.equal(resultado.atividade.terminoReal, "2026-11-06");
    }
  });
  it("reabre somente a conclusão da Atividade, preservando o término anterior no histórico", () => {
    const resultado = atualizarProgresso(
      atividade({ progresso: 100, inicioReal: "2026-11-02", terminoReal: "2026-11-06" }),
      comando({ novoProgresso: 80, justificativa: "Medição anterior precisava de correção." }),
      autoria,
    );
    assert.equal(resultado.tipo, "Atualizado");
    if (resultado.tipo !== "Atualizado") return;
    assert.equal(resultado.atividade.terminoReal, undefined);
    assert.equal(resultado.atualizacao.terminoRealAnterior, "2026-11-06");
    assert.equal(resultado.atividade.inicioReal, "2026-11-02");
  });
  it("rejeita atualizações de Atividade cancelada", () => {
    assert.equal(
      atualizarProgresso(atividade({ cancelada: true }), comando(), autoria).tipo,
      "AtividadeCancelada",
    );
  });
  it("exige chave de origem de Controle e mantém a mesma regra de redução", () => {
    assert.equal(
      atualizarProgresso(atividade(), comando({ origem: "Controle Operacional da Obra" }), autoria)
        .tipo,
      "DadosInvalidos",
    );
    const resultado = atualizarProgresso(
      atividade(),
      comando({ origem: "Controle Operacional da Obra", chaveOrigem: "andamento-1" }),
      autoria,
    );
    assert.equal(resultado.tipo, "Atualizado");
    if (resultado.tipo === "Atualizado") {
      assert.equal(resultado.atualizacao.chaveOrigem, "andamento-1");
    }
    assert.equal(
      atualizarProgresso(
        atividade({ progresso: 80 }),
        comando({ origem: "Controle Operacional da Obra", chaveOrigem: "andamento-2" }),
        autoria,
      ).tipo,
      "DadosInvalidos",
    );
  });
  it("não aceita data inválida, término prematuro ou autoria sem instante com fuso", () => {
    assert.equal(
      atualizarProgresso(atividade(), comando({ dataReferencia: "2026-02-30" }), autoria).tipo,
      "DadosInvalidos",
    );
    assert.equal(
      atualizarProgresso(atividade(), comando({ terminoReal: "2026-11-06" }), autoria).tipo,
      "DadosInvalidos",
    );
    assert.equal(
      atualizarProgresso(atividade(), comando(), { ...autoria, instante: "2026-11-19" }).tipo,
      "DadosInvalidos",
    );
  });
});
