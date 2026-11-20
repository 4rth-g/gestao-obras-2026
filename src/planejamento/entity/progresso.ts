import { dataISOValida, instanteISOValido } from "./calendario.ts";
import type {
  Atividade,
  AtualizacaoProgresso,
  ComandoProgresso,
  DataISO,
  Etapa,
  PlanoExecucao,
  ProblemaPlano,
  SituacaoAtividade,
} from "./tipos.ts";

export function percentualValido(percentual: number): boolean {
  return Number.isFinite(percentual) && percentual >= 0 && percentual <= 100;
}

function mediaPonderada(itens: readonly { peso: number; progresso: number }[]): number {
  if (itens.length === 0) return 0;
  // Escala relativa evita estouro na soma de pesos grandes, sem arredondar o resultado.
  let maiorPeso = 0;
  for (const item of itens) {
    if (!Number.isFinite(item.peso) || item.peso <= 0 || !percentualValido(item.progresso)) {
      throw new Error("Peso ou progresso inválido para calcular a média ponderada.");
    }
    maiorPeso = Math.max(maiorPeso, item.peso);
  }
  let somaPesos = 0;
  let somaProgresso = 0;
  for (const item of itens) {
    const pesoRelativo = item.peso / maiorPeso;
    somaPesos += pesoRelativo;
    somaProgresso += pesoRelativo * item.progresso;
  }
  return Math.min(100, Math.max(0, somaProgresso / somaPesos));
}

/** RF-PEX-09: atividades canceladas não entram em numerador nem denominador. */
export function calcularProgressoEtapa(etapa: Etapa, atividades: readonly Atividade[]): number {
  return mediaPonderada(
    atividades.filter((atividade) => atividade.etapaId === etapa.id && !atividade.cancelada),
  );
}

/** RF-PEX-10: peso da Etapa é independente dos pesos das suas Atividades. */
export function calcularProgressoObra(plano: PlanoExecucao): number {
  const porEtapa = new Map<string, Atividade[]>();
  for (const atividade of plano.atividades) {
    const lista = porEtapa.get(atividade.etapaId) ?? [];
    lista.push(atividade);
    porEtapa.set(atividade.etapaId, lista);
  }
  return mediaPonderada(
    plano.etapas.map((etapa) => ({
      peso: etapa.peso,
      progresso: calcularProgressoEtapa(etapa, porEtapa.get(etapa.id) ?? []),
    })),
  );
}

/** Precedência da tabela 59. A data atual é recebida, não lida dentro da entidade. */
export function calcularSituacaoAtividade(atividade: Atividade, hoje: DataISO): SituacaoAtividade {
  if (!dataISOValida(hoje)) throw new Error("Data de referência inválida.");
  if (atividade.cancelada) return "Cancelada";
  if (atividade.progresso === 100 && atividade.terminoReal) return "Concluída";
  if (atividade.progresso < 100 && hoje > atividade.terminoPlanejado) return "Atrasada";
  if (atividade.progresso > 0 && atividade.progresso < 100) return "Em andamento";
  if (atividade.progresso === 0) return "Não iniciada";
  throw new Error("Estado inconsistente: progresso 100 sem término real, ou percentual inválido.");
}

export function calcularIndicadoresPlano(plano: PlanoExecucao, hoje: DataISO) {
  return {
    progressoGeral: calcularProgressoObra(plano),
    atividadesAtrasadas: plano.atividades.filter(
      (atividade) => calcularSituacaoAtividade(atividade, hoje) === "Atrasada",
    ).length,
  };
}

export type ResultadoProgresso =
  | { tipo: "Atualizado"; atividade: Atividade; atualizacao: AtualizacaoProgresso }
  | { tipo: "AtividadeCancelada" }
  | { tipo: "DadosInvalidos"; problemas: readonly ProblemaPlano[] };

/** RF-PEX-23 a 28. A autorização e a gravação atômica pertencem ao control/repositório. */
export function atualizarProgresso(
  atividade: Atividade,
  comando: ComandoProgresso,
  autoria: Readonly<{ autorId: string; instante: string }>,
): ResultadoProgresso {
  if (atividade.cancelada) return { tipo: "AtividadeCancelada" };
  const problemas: ProblemaPlano[] = [];
  const rejeitar = (campo: string, mensagem: string) => {
    problemas.push({
      codigo: "PROGRESSO_INVALIDO",
      entidade: "Atividade",
      itemId: atividade.id,
      campo,
      mensagem,
    });
  };
  if (!percentualValido(comando.novoProgresso)) {
    rejeitar("novoProgresso", "O progresso deve ser um número entre 0 e 100.");
  }
  if (!dataISOValida(comando.dataReferencia)) {
    rejeitar("dataReferencia", "Informe uma data válida.");
  }
  const justificativa = comando.justificativa?.trim();
  if (
    comando.novoProgresso < atividade.progresso &&
    (!justificativa || justificativa.length < 10 || justificativa.length > 500)
  ) {
    rejeitar("justificativa", "Reduzir o progresso exige justificativa de 10 a 500 caracteres.");
  }
  if (justificativa && justificativa.length > 500) {
    rejeitar("justificativa", "Máximo de 500 caracteres.");
  }
  if (!autoria.autorId.trim() || !instanteISOValido(autoria.instante)) {
    rejeitar("autoria", "Autor e instante válido são obrigatórios.");
  }
  if (
    comando.origem !== "Planejamento e Execução" &&
    comando.origem !== "Controle Operacional da Obra"
  ) {
    rejeitar("origem", "Origem de progresso inválida.");
  }
  if (comando.origem === "Controle Operacional da Obra" && !comando.chaveOrigem?.trim()) {
    rejeitar("chaveOrigem", "Andamento recebido exige chave de origem para impedir duplicação.");
  }
  const inicioReal =
    atividade.inicioReal ?? (comando.novoProgresso > 0 ? comando.dataReferencia : undefined);
  const terminoReal =
    comando.novoProgresso === 100 ? (comando.terminoReal ?? atividade.terminoReal) : undefined;
  if (comando.novoProgresso === 100 && (!terminoReal || !dataISOValida(terminoReal))) {
    rejeitar("terminoReal", "Progresso 100 exige uma data real de término válida.");
  }
  if (terminoReal && inicioReal && terminoReal < inicioReal) {
    rejeitar("terminoReal", "O término real não pode ser anterior ao início real.");
  }
  if (comando.novoProgresso < 100 && comando.terminoReal) {
    rejeitar("terminoReal", "A data real de término só se aplica ao progresso 100.");
  }
  if (problemas.length > 0) return { tipo: "DadosInvalidos", problemas };

  // Retira o término do estado vigente em uma redução; preserva o valor no registro histórico.
  const { inicioReal: inicioAnterior, terminoReal: terminoAnterior, ...dadosAtividade } = atividade;
  const atualizada: Atividade = {
    ...dadosAtividade,
    progresso: comando.novoProgresso,
    ...(inicioReal ? { inicioReal } : {}),
    ...(terminoReal ? { terminoReal } : {}),
  };
  const atualizacao: AtualizacaoProgresso = {
    atividadeId: atividade.id,
    progressoAnterior: atividade.progresso,
    novoProgresso: comando.novoProgresso,
    dataReferencia: comando.dataReferencia,
    ...autoria,
    origem: comando.origem,
    ...(comando.chaveOrigem ? { chaveOrigem: comando.chaveOrigem } : {}),
    ...(justificativa ? { justificativa } : {}),
    ...(inicioAnterior ? { inicioRealAnterior: inicioAnterior } : {}),
    ...(terminoAnterior ? { terminoRealAnterior: terminoAnterior } : {}),
    ...(inicioReal ? { inicioReal } : {}),
    ...(terminoReal ? { terminoReal } : {}),
  };
  return { tipo: "Atualizado", atividade: atualizada, atualizacao };
}
