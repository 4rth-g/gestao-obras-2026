import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import type { PapelObra } from "./papel-obra.ts";
import { pode } from "./permissoes-obra.ts";

/** Indicadores exibidos no panorama da obra (tabela da ERS), na ordem da tabela. */
export const INDICADORES_OBRA = [
  { categoria: "Cronograma", modulo: "Planejamento e Execução" },
  { categoria: "Custos", modulo: "Orçamento e Custos" },
  { categoria: "Equipe", modulo: "Pessoas e Equipes" },
  { categoria: "Materiais", modulo: "Materiais e Estoque" },
  { categoria: "Compras", modulo: "Compras e Fornecedores" },
  { categoria: "Equipamentos", modulo: "Ferramentas e Maquinário" },
  { categoria: "Controle operacional", modulo: "Controle Operacional da Obra" },
] as const;
export type IndicadorObra = (typeof INDICADORES_OBRA)[number];

const CATEGORIAS_PARA_TODOS: readonly string[] = ["Cronograma", "Custos", "Controle operacional"];

/** Indicadores que o usuário pode consultar (tabela de permissões da ERS). */
export function indicadoresVisiveis(
  usuario: UsuarioAutenticado,
  papeis: readonly PapelObra[],
): IndicadorObra[] {
  return INDICADORES_OBRA.filter((indicador) =>
    CATEGORIAS_PARA_TODOS.includes(indicador.categoria)
      ? pode(usuario, "Consultar indicadores de cronograma, custos e controle", papeis)
      : pode(usuario, "Consultar demais indicadores", papeis),
  );
}
