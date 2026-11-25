
import { esquemaCadastroItemMaquinario } from
  "../entity/esquema-item-maquinario.ts";


import type { RepositorioItensMaquinario } from
  "./repositorio-itens-maquinario";


export type ResultadoCadastroItem =
  | { tipo: "Cadastrado"; id: string }
  | { tipo: "DadosInvalidos"; campos: string[] }
  | { tipo: "IdentificacaoEmUso" }
  | { tipo: "ErroInterno" };


export async function cadastrarItemMaquinario(
  entrada: unknown,
  repositorio: RepositorioItensMaquinario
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

  } catch {
    return { tipo: "ErroInterno" };
  }
}
