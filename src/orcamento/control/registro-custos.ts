export const REGISTRO_CUSTOS = Symbol("RegistroCustos");
export type CompromissoPedido = {
  pedidoId: string;
  codigoPedido: string;
  obra: string;
  categoria: string;
  valorCentavos: number;
  data: string;
};
/** A recusa lança erro e reverte a transação da origem. Não é publicação em memória. */
export interface RegistroCustos {
  comprometer(e: CompromissoPedido): Promise<void>;
  realizarRecebimento(e: CompromissoPedido & { recebimentoId: string }): Promise<string>;
  realizarAlocacao(e: {
    alocacaoId: string;
    origem: "Pessoas" | "Ferramentas";
    obra: string;
    etapaId: string;
    atividadeId: string;
    dias: number;
    diariaCentavos: number;
    data: string;
  }): Promise<void>;
}
