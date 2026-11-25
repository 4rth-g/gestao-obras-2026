// Situações da obra e transições permitidas (RF-OBR-21 a 27).
export const SITUACOES_OBRA = [
  "Em planejamento",
  "Em execução",
  "Paralisada",
  "Concluída",
  "Cancelada",
] as const;

export type SituacaoObra = (typeof SITUACOES_OBRA)[number];

export type CondicaoTransicao = "Responsável técnico associado" | "Justificativa" | "Nenhuma";

export type TransicaoObra = {
  readonly de: SituacaoObra;
  readonly para: SituacaoObra;
  readonly condicao: CondicaoTransicao;
};

export const TRANSICOES_OBRA: readonly TransicaoObra[] = [
  { de: "Em planejamento", para: "Em execução", condicao: "Responsável técnico associado" },
  { de: "Em planejamento", para: "Cancelada", condicao: "Justificativa" },
  { de: "Em execução", para: "Paralisada", condicao: "Justificativa" },
  { de: "Em execução", para: "Concluída", condicao: "Nenhuma" },
  { de: "Paralisada", para: "Em execução", condicao: "Nenhuma" },
  { de: "Paralisada", para: "Cancelada", condicao: "Justificativa" },
];

export function transicoesPossiveis(situacao: SituacaoObra): SituacaoObra[] {
  return TRANSICOES_OBRA.filter((transicao) => transicao.de === situacao).map(
    (transicao) => transicao.para,
  );
}

export function buscarTransicao(de: SituacaoObra, para: SituacaoObra): TransicaoObra | undefined {
  return TRANSICOES_OBRA.find((transicao) => transicao.de === de && transicao.para === para);
}

export function situacaoEncerrada(situacao: SituacaoObra): boolean {
  return situacao === "Concluída" || situacao === "Cancelada";
}
