/**
 * UC-FER-02 / RF-FER-03 / RNF-FER-01
 * Contrato da agenda. A persistência deve verificar conflitos
 * e gravar a operação de forma atômica.
 */

export const REPOSITORIO_AGENDA = Symbol("RepositorioAgendaFER");

export interface NovaReserva {
  itemId: string;
  obraCodigo: string;
  atividadeId: string;
  inicio: Date;
  fim: Date;
  autorId: string;
}

export type ResultadoGravacaoReserva =
  | { tipo: "Criada"; id: string }
  | { tipo: "ItemNaoEncontrado" }
  | { tipo: "ItemInativo" }
  | { tipo: "Conflito" };

export interface RepositorioAgenda {
  transacionar<T>(operacao: () => Promise<T>): Promise<T>;

  criarReserva(dados: NovaReserva): Promise<ResultadoGravacaoReserva>;
}
