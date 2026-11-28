export const RECEBIMENTO_SAIDAS_MATERIAIS = Symbol("RecebimentoSaidasMateriais");
export type ConsumoMaterialFinanceiro = {
  loteId: string;
  custoId: string | null;
  quantidade: string;
  valorCentavos: number | null;
};
export type SaidaMaterialFinanceira = {
  etapaId: string;
  consumos: ConsumoMaterialFinanceiro[];
  movimentacaoId: string;
  obra: string;
  atividadeId: string;
  materialId: string;
  quantidade: string;
};
export interface RecebimentoSaidasMateriais {
  receber(e: SaidaMaterialFinanceira): Promise<void>;
}
