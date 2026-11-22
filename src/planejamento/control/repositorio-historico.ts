import type { ConsultaObrasPlanejamento } from "../../obras/api.ts";
import type { RegistroHistoricoBruto } from "../entity/apresentar-historico.ts";
export interface TransacaoHistorico {
  /** Retorna até tamanho+1, em ordem decrescente de instante e UUID. undefined indica cursor fora da Obra. */
  listar(
    obra: string,
    antesDe: string | undefined,
    tamanho: number,
  ): Promise<readonly RegistroHistoricoBruto[] | undefined>;
}
export interface RepositorioHistorico {
  transacionar<T>(f: (tx: TransacaoHistorico) => Promise<T>): Promise<T>;
}
export const REPOSITORIO_HISTORICO = Symbol("RepositorioHistoricoPlanejamento");
export type ServicosHistorico = {
  repositorio: RepositorioHistorico;
  obras: ConsultaObrasPlanejamento;
};
