import type { ErrosDeCampo } from "../../compartilhado/erros-de-campo.ts";
import { camposInvalidos, falha } from "../../compartilhado/resultado.ts";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import { esquemaCadastroObra } from "../entity/esquema-obra.ts";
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
  usuario: UsuarioAutenticado,
  entrada: unknown,
): Promise<ResultadoCadastro> {
  const usuarioId = usuario.id;

  const validacao = esquemaCadastroObra.safeParse(entrada); // A3
  if (!validacao.success) {
    return camposInvalidos(validacao.error);
  }
  const dados = validacao.data;
  try {
    if (await obras.existeAtivaComNome(dados.nome)) return { tipo: "NomeEmUso", nome: dados.nome }; // A4
    if (!(await obras.obterProprietario(dados.proprietarioId))) {
      return { tipo: "CamposInvalidos", erros: { proprietarioId: "Proprietário não encontrado" } };
    }

    const codigo = await obras.cadastrar(dados, usuarioId);
    if (codigo === undefined) return { tipo: "NomeEmUso", nome: dados.nome };
    return { tipo: "Cadastrada", codigo };
  } catch {
    return falha("FalhaAoGravar"); // E1
  }
}
