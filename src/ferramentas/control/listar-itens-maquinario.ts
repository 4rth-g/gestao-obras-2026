import { esquemaFiltrosListagemItens } from "../entity/esquema-listagem-itens.ts";

import type { ItemResumoMaquinario } from "../entity/esquema-listagem-itens.ts";

import type { ConsultaItensMaquinario } from "./repositorio-listagem-itens.ts";

export type ResultadoListagemItens =
  | { tipo: "ItensListados"; itens: ItemResumoMaquinario[] }
  | { tipo: "DadosInvalidos"; campos: string[] }
  | { tipo: "ErroInterno" };

// UC-FER-01 / T-FER-1:
// Validar filtros e consultar os itens cadastrados.
export async function listarItensMaquinario(
  entrada: unknown,
  consulta: ConsultaItensMaquinario,
): Promise<ResultadoListagemItens> {
  const validacao = esquemaFiltrosListagemItens.safeParse(entrada);

  if (!validacao.success) {
    return {
      tipo: "DadosInvalidos",
      campos: validacao.error.issues.map((erro) => erro.path.join(".") || "filtros"),
    };
  }

  try {
    const itens = await consulta.listar(validacao.data);

    return {
      tipo: "ItensListados",
      itens,
    };
  } catch {
    return { tipo: "ErroInterno" };
  }
}
