import type { Atividade, LinhaBase, PlanoExecucao } from "./tipos.ts";

export type ResultadoCancelamento =
  | { tipo: "Cancelada"; atividade: Atividade }
  | { tipo: "JaCancelada" }
  | { tipo: "JustificativaInvalida" };

/** RF-PEX-07: cancelamento preserva identidade, progresso e datas para auditoria. */
export function cancelarAtividade(atividade: Atividade, motivo: string): ResultadoCancelamento {
  if (atividade.cancelada) return { tipo: "JaCancelada" };
  const justificativa = motivo.trim();
  if (justificativa.length < 10 || justificativa.length > 500) {
    return { tipo: "JustificativaInvalida" };
  }
  return {
    tipo: "Cancelada",
    atividade: { ...atividade, cancelada: true, motivoCancelamento: justificativa },
  };
}

/** RF-PEX-04: a consulta a referências externas é feita pelo control na fonte oficial. */
export function verificarExclusaoEtapa(
  etapaId: string,
  plano: PlanoExecucao,
  linhasBase: readonly LinhaBase[],
  temReferenciaExterna: boolean,
): { tipo: "Permitida" } | { tipo: "Rejeitada"; motivo: string } {
  if (!plano.etapas.some((etapa) => etapa.id === etapaId)) {
    return { tipo: "Rejeitada", motivo: "Etapa não encontrada nesta Obra." };
  }
  if (plano.atividades.some((atividade) => atividade.etapaId === etapaId)) {
    return { tipo: "Rejeitada", motivo: "Etapa possui Atividade, inclusive cancelada." };
  }
  if (temReferenciaExterna) {
    return { tipo: "Rejeitada", motivo: "Etapa possui referência de outro módulo." };
  }
  if (plano.marcos.some((marco) => marco.etapaId === etapaId)) {
    return {
      tipo: "Rejeitada",
      motivo: "Etapa possui Marco vinculado; reveja o vínculo antes de excluir.",
    };
  }
  if (
    linhasBase.some(
      (linha) =>
        linha.plano.codigoObra === plano.codigoObra &&
        linha.plano.etapas.some((etapa) => etapa.id === etapaId),
    )
  ) {
    return { tipo: "Rejeitada", motivo: "Etapa participa de linha de base aprovada." };
  }
  return { tipo: "Permitida" };
}
