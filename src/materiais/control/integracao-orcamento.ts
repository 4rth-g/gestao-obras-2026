export type EventoSaidaMaterialOrcamento = Readonly<{
  movimentacaoId: string;
  obraCodigo: string;
  materialId: string;
  quantidade: number;
  atividadeId: string;
  registradaEm: string;
}>;

export type SituacaoPendenciaOrcamento = "Pendente" | "Processada" | "Falha";

export type PendenciaApropriacaoSaida = Readonly<{
  id: string;
  movimentacaoId: string;
  obraCodigo: string;
  materialId: string;
  atividadeId: string;
  quantidade: number;
  situacao: SituacaoPendenciaOrcamento;
  tentativas: number;
  ultimoErro: string | null;
  registradaEm: string;
  processadaEm: string | null;
}>;

export type ConsumidorSaidaOrcamento = (evento: EventoSaidaMaterialOrcamento) => Promise<void>;

export type ResultadoReprocessamentoOrcamento = Readonly<{
  totalAvaliadas: number;
  processadas: number;
  falhas: number;
}>;

export interface PublicadorSaidaOrcamento {
  publicarSaida(evento: EventoSaidaMaterialOrcamento): Promise<void>;
  listarPendencias?(obraCodigo: string): Promise<readonly PendenciaApropriacaoSaida[]>;
  reprocessarPendencias?(
    obraCodigo: string,
    consumidor: ConsumidorSaidaOrcamento,
  ): Promise<ResultadoReprocessamentoOrcamento>;
}

export const PUBLICADOR_SAIDA_ORCAMENTO = Symbol("PublicadorSaidaOrcamento");
