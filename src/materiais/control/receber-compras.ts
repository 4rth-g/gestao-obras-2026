export const ENTRADA_RECEBIMENTO_COMPRAS = Symbol("EntradaRecebimentoCompras");
export type EventoEntradaCompra = {
  recebimentoId: string;
  obra: string;
  depositoId: string;
  autorId: string;
  custoId: string;
  itens: { itemId: string; materialId: string; quantidade: string; valorCentavos: number }[];
};
export interface EntradaRecebimentoCompras {
  receber(e: EventoEntradaCompra): Promise<void>;
}
