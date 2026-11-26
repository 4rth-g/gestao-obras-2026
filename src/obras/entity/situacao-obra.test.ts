import { describe, expect, it } from "@jest/globals";
import {
  buscarTransicao,
  situacaoEncerrada,
  SITUACOES_OBRA,
  transicoesPossiveis,
  type CondicaoTransicao,
  type SituacaoObra,
} from "./situacao-obra.ts";

/**
 * Tabela de transições da ERS, escrita de novo aqui (e não importada) para que o teste
 * compare com a especificação.
 */
const TRANSICOES_ERS: readonly [SituacaoObra, SituacaoObra, CondicaoTransicao][] = [
  ["Em planejamento", "Em execução", "Responsável técnico associado"],
  ["Em planejamento", "Cancelada", "Justificativa"],
  ["Em execução", "Paralisada", "Justificativa"],
  ["Paralisada", "Em execução", "Nenhuma"],
  ["Paralisada", "Cancelada", "Justificativa"],
  ["Em execução", "Concluída", "Nenhuma"],
];

/** As 25 combinações de situação de origem e destino, com a indicação de permitida ou não. */
const TODAS_AS_COMBINACOES = SITUACOES_OBRA.flatMap((de) =>
  SITUACOES_OBRA.map((para): [SituacaoObra, SituacaoObra, boolean] => [
    de,
    para,
    TRANSICOES_ERS.some(([origem, destino]) => origem === de && destino === para),
  ]),
);

describe("buscarTransicao (RF-OBR-21): somente as transições da ERS", () => {
  it.each(TODAS_AS_COMBINACOES)("%s → %s permitida: %s", (de, para, permitida) => {
    expect(buscarTransicao(de, para) !== undefined).toBe(permitida);
  });

  it.each(TRANSICOES_ERS)("%s → %s exige: %s", (de, para, condicao) => {
    expect(buscarTransicao(de, para)?.condicao).toBe(condicao);
  });
});

describe("transicoesPossiveis (UC-OBR-05, passo 1)", () => {
  it.each<[SituacaoObra, SituacaoObra[]]>([
    ["Em planejamento", ["Em execução", "Cancelada"]],
    ["Em execução", ["Paralisada", "Concluída"]],
    ["Paralisada", ["Em execução", "Cancelada"]],
    ["Concluída", []],
    ["Cancelada", []],
  ])("a partir de %s: %j", (situacao, esperado) => {
    expect(transicoesPossiveis(situacao)).toEqual(esperado);
  });
});

describe("situacaoEncerrada (RF-OBR-26, RF-OBR-27)", () => {
  it.each<[SituacaoObra, boolean]>([
    ["Em planejamento", false],
    ["Em execução", false],
    ["Paralisada", false],
    ["Concluída", true],
    ["Cancelada", true],
  ])("%s encerrada: %s", (situacao, encerrada) => {
    expect(situacaoEncerrada(situacao)).toBe(encerrada);
  });
});
