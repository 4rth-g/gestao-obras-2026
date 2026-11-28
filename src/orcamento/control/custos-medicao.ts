export const CUSTOS_MEDICAO = Symbol("CustosMedicao");
export interface CustosMedicao {
  realizar(e: {
    medicaoId: string;
    obra: string;
    atividadeId: string;
    etapaId: string;
    pedidoId?: string;
    categoria: string;
    valorCentavos: number;
    data: string;
  }): Promise<void>;
}
