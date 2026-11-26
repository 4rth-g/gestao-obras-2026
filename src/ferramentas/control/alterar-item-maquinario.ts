import { z } from "zod";
import { IdentificacaoDuplicadaError } from "./repositorio-itens-maquinario.ts";

import { esquemaCadastroItemMaquinario } from "../entity/esquema-item-maquinario.ts";
import { esquemaAlteracaoItemMaquinario } from "../entity/esquema-alteracao-item-maquinario.ts";

import type { RepositorioAlteracaoItens } from "./repositorio-alteracao-itens.ts";

export type ResultadoAlteracaoItem =
  | { tipo: "Alterado"; id: string }
  | { tipo: "NaoEncontrado" }
  | { tipo: "DadosInvalidos"; campos: string[] }
  | { tipo: "IdentificacaoEmUso" }
  | { tipo: "ErroInterno" };

// UC-FER-01 / RF-FER-01 — Alterar item mantendo os vínculos originais.
export async function alterarItemMaquinario(
  id: string,
  entrada: unknown,
  repositorio: RepositorioAlteracaoItens,
): Promise<ResultadoAlteracaoItem> {
  if (!z.uuid().safeParse(id).success) {
    return { tipo: "DadosInvalidos", campos: ["id"] };
  }

  const validacao = esquemaAlteracaoItemMaquinario.safeParse(entrada);

  if (!validacao.success) {
    return {
      tipo: "DadosInvalidos",
      campos: validacao.error.issues.map((erro) => String(erro.path[0] ?? "dados")),
    };
  }

  try {
    const atual = await repositorio.buscarPorId(id);

    if (!atual) {
      return { tipo: "NaoEncontrado" };
    }

    const dados = validacao.data;

    // Reutilizar regras de equipamento, origem e precisão monetária.
    const regras = esquemaCadastroItemMaquinario.safeParse({
      descricao: dados.descricao,
      categoria: dados.categoria,
      identificacao: dados.identificacao,
      diaria: dados.diaria,
      tipo: atual.tipo,
      origem: atual.origem,
      itemPedidoId: atual.itemPedidoId,
    });

    if (!regras.success) {
      return {
        tipo: "DadosInvalidos",
        campos: regras.error.issues.map((erro) => String(erro.path[0] ?? "dados")),
      };
    }

    if (
      dados.identificacao !== null &&
      dados.identificacao !== atual.identificacao &&
      (await repositorio.identificacaoEmOutroItem(dados.identificacao, id))
    ) {
      return { tipo: "IdentificacaoEmUso" };
    }

    await repositorio.alterar(id, dados);

    return { tipo: "Alterado", id };
  } catch (erro) {
    if (erro instanceof IdentificacaoDuplicadaError) {
      return { tipo: "IdentificacaoEmUso" };
    }

    return { tipo: "ErroInterno" };
  }
}
