import type { ErrosDeCampo } from "../../compartilhado/erros-de-campo.ts";
import { camposInvalidos, falha } from "../../compartilhado/resultado.ts";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import { esquemaProfissionalTecnico, type ProfissionalTecnico } from "../entity/esquema-obra.ts";
import type { RepositorioObras } from "./repositorio-obras.ts";

/** Resultados do cadastro de Profissional técnico (UC-OBR-07; A2 do UC-OBR-01). */
export type ResultadoCadastroProfissional =
  | { tipo: "ProfissionalCadastrado"; id: string }
  | { tipo: "CamposInvalidos"; erros: ErrosDeCampo }
  | { tipo: "RegistroEmUso" } // RF-OBR-10
  | { tipo: "SemPermissao" }
  | { tipo: "FalhaAoGravar" };

/** UC-OBR-07 depende do perfil de acesso: Gestor ou Administrador (ERS, permissões). */
const temPerfilGestor = (usuario: UsuarioAutenticado) =>
  usuario.perfis.includes("gestor") || usuario.perfis.includes("administrador");

/** RF-OBR-10: cadastra o Profissional técnico, recusando conselho, UF e registro repetidos. */
export async function cadastrarProfissional(
  obras: RepositorioObras,
  usuario: UsuarioAutenticado,
  entrada: unknown,
): Promise<ResultadoCadastroProfissional> {
  if (!temPerfilGestor(usuario)) return falha("SemPermissao");
  const validacao = esquemaProfissionalTecnico.safeParse(entrada);
  if (!validacao.success) return camposInvalidos(validacao.error);
  try {
    const id = await obras.cadastrarProfissional(validacao.data);
    return id ? { tipo: "ProfissionalCadastrado", id } : falha("RegistroEmUso");
  } catch {
    return falha("FalhaAoGravar");
  }
}

/** RF-OBR-09: busca por parte do nome ou do número de registro. */
export async function buscarProfissionais(
  obras: RepositorioObras,
  usuario: UsuarioAutenticado,
  texto: string,
): Promise<ProfissionalTecnico[]> {
  return temPerfilGestor(usuario) && texto.trim() ? obras.buscarProfissionais(texto.trim()) : [];
}
