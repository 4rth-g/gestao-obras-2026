import type { ErrosDeCampo } from "../../compartilhado/erros-de-campo.ts";
import { camposInvalidos, falha } from "../../compartilhado/resultado.ts";
import { esquemaObra } from "../entity/esquema-obra.ts";
import type { RepositorioObras } from "./repositorio-obras.ts";

/** Resultados possíveis do UC-OBR-01: a tela trata cada um com um switch exaustivo. */
export type ResultadoCadastro =
  | { tipo: "Cadastrada"; codigo: string }
  | { tipo: "CamposInvalidos"; erros: ErrosDeCampo }
  | { tipo: "NomeEmUso"; nome: string }
  | { tipo: "FalhaAoGravar" };

/** UC-OBR-01 Cadastrar obra: valida, confere o nome e grava. */
export async function cadastrarObra(
  obras: RepositorioObras,
  entrada: unknown,
): Promise<ResultadoCadastro> {
  const validacao = esquemaObra.safeParse(entrada); // A1
  if (!validacao.success) {
    return camposInvalidos(validacao.error);
  }

  const dados = validacao.data;
  if (await obras.existeAtivaComNome(dados.nome)) return { tipo: "NomeEmUso", nome: dados.nome }; // A2

  try {
    const codigo = await obras.cadastrar(dados);
    return { tipo: "Cadastrada", codigo };
  } catch {
    return falha("FalhaAoGravar"); // E1
  }
}
