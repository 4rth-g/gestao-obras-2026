
import type {
  DadosCadastroItemMaquinario,
} from "../entity/esquema-item-maquinario";

export const REPOSITORIO_ITENS_MAQUINARIO =
  Symbol("RepositorioItensMaquinario");

export interface RepositorioItensMaquinario {
  existeComIdentificacao(
    identificacao: string
  ): Promise<boolean>;

  cadastrar(
    dados: DadosCadastroItemMaquinario
  ): Promise<string>;
}
