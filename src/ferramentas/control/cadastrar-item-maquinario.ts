
import { esquemaCadastroItemMaquinario } from
  "../entity/esquema-item-maquinario.ts";



import {
  IdentificacaoDuplicadaError,
  type RepositorioItensMaquinario,
} from "./repositorio-itens-maquinario.ts";


import type { ConsultaLocacao } from "./consulta-locacao.ts";


export type ResultadoCadastroItem =
  | { tipo: "Cadastrado"; id: string }
  | { tipo: "DadosInvalidos"; campos: string[] }
  | { tipo: "IdentificacaoEmUso" }
  | { tipo: "ErroInterno" };



export async function cadastrarItemMaquinario(
  entrada: unknown,
  repositorio: RepositorioItensMaquinario,
  consultaLocacao?: ConsultaLocacao
): Promise<ResultadoCadastroItem> {



  const validacao =
    esquemaCadastroItemMaquinario.safeParse(entrada);

  if (!validacao.success) {
    return {
      tipo: "DadosInvalidos",
      campos: validacao.error.issues.map(
        (erro) => erro.path.join(".") || "item"
      ),
    };
  }

  const dados = validacao.data;

  try {

 // UC-FER-01 / RF-FER-01 — Acordo FER-COM:
// Consultar COM antes de cadastrar um item locado.
    if (dados.origem === "locado") {
      if (!consultaLocacao) {
        return { tipo: "ErroInterno" };
      }

      const itemPedidoId = dados.itemPedidoId;

      if (!itemPedidoId) {
        return {
          tipo: "DadosInvalidos",
          campos: ["itemPedidoId"],
        };
      }

      const resultado = await consultaLocacao.verificarItemPedido(
        itemPedidoId
      );

      if (resultado.tipo !== "Elegivel") {
        return {
          tipo: "DadosInvalidos",
          campos: ["itemPedidoId"],
        };
      }
    }

    if (
      dados.identificacao &&
      await repositorio.existeComIdentificacao(
        dados.identificacao
      )
    ) {
      return { tipo: "IdentificacaoEmUso" };
    }


    const id = await repositorio.cadastrar(dados);

    return { tipo: "Cadastrado", id };


} catch (erro) {
  if (erro instanceof IdentificacaoDuplicadaError) {
    return { tipo: "IdentificacaoEmUso" };
  }

  return { tipo: "ErroInterno" };
}
}
