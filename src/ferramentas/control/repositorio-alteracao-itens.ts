import type { DadosAlteracaoItemMaquinario } from "../entity/esquema-alteracao-item-maquinario.ts";

// UC-FER-01 / RF-FER-01 — Dados para validar alterações.
export type ItemParaAlteracao = {
  tipo: "ferramenta" | "equipamento";
  origem: "proprio" | "locado";
  identificacao: string | null;
  itemPedidoId: string | null;
};

export const REPOSITORIO_ALTERACAO_ITENS = Symbol("RepositorioAlteracaoItens");

export interface RepositorioAlteracaoItens {
  buscarPorId(id: string): Promise<ItemParaAlteracao | null>;

  identificacaoEmOutroItem(identificacao: string, id: string): Promise<boolean>;

  alterar(id: string, dados: DadosAlteracaoItemMaquinario): Promise<void>;
}
