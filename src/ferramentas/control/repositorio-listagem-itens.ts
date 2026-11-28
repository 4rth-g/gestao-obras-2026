import type {
  FiltrosListagemItens,
  ItemResumoMaquinario,
} from "../entity/esquema-listagem-itens.ts";

// UC-FER-01 / T-FER-1:
// Contrato de consulta dos itens de maquinário.
export const CONSULTA_ITENS_MAQUINARIO = Symbol("ConsultaItensMaquinario");

export interface ConsultaItensMaquinario {
  listar(filtros: FiltrosListagemItens): Promise<ItemResumoMaquinario[]>;
}
