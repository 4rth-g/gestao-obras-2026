export type EventoSaidaMaterialOrcamento = Readonly<{
  movimentacaoId: string;
  obraCodigo: string;
  materialId: string;
  quantidade: number;
  atividadeId: string;
  registradaEm: string;
}>;

export interface PublicadorSaidaOrcamento {
  publicarSaida(evento: EventoSaidaMaterialOrcamento): Promise<void>;
}

export const PUBLICADOR_SAIDA_ORCAMENTO = Symbol("PublicadorSaidaOrcamento");
