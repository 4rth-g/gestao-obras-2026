import type { ErrosDeCampo } from "../../compartilhado/erros-de-campo.ts";
import { camposInvalidos, falha } from "../../compartilhado/resultado.ts";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import { somenteDigitos } from "../entity/documento.ts";
import { esquemaProprietario, type Proprietario } from "../entity/esquema-obra.ts";
import type { RepositorioObras } from "./repositorio-obras.ts";

/** Resultados do cadastro de Proprietário (UC-OBR-07; A1 do UC-OBR-01). */
export type ResultadoCadastroProprietario =
  | { tipo: "ProprietarioCadastrado"; id: string }
  | { tipo: "CamposInvalidos"; erros: ErrosDeCampo }
  | { tipo: "DocumentoEmUso" } // RF-OBR-08
  | { tipo: "SemPermissao" }
  | { tipo: "FalhaAoGravar" };

/** UC-OBR-07 depende do perfil de acesso: Gestor ou Administrador (ERS, permissões). */
const temPerfilGestor = (usuario: UsuarioAutenticado) =>
  usuario.perfis.includes("gestor") || usuario.perfis.includes("administrador");

/** RF-OBR-08: cadastra o Proprietário, recusando documento já cadastrado. */
export async function cadastrarProprietario(
  obras: RepositorioObras,
  usuario: UsuarioAutenticado,
  entrada: unknown,
): Promise<ResultadoCadastroProprietario> {
  if (!temPerfilGestor(usuario)) return falha("SemPermissao");
  const validacao = esquemaProprietario.safeParse(entrada);
  if (!validacao.success) return camposInvalidos(validacao.error);
  try {
    const id = await obras.cadastrarProprietario(validacao.data);
    return id ? { tipo: "ProprietarioCadastrado", id } : falha("DocumentoEmUso");
  } catch {
    return falha("FalhaAoGravar");
  }
}

/** RF-OBR-07: busca somente pelo documento completo (não há busca por nome). */
export async function buscarProprietario(
  obras: RepositorioObras,
  usuario: UsuarioAutenticado,
  documento: string,
): Promise<Proprietario | undefined> {
  const digitos = somenteDigitos(documento);
  return temPerfilGestor(usuario) && digitos ? obras.buscarProprietario(digitos) : undefined;
}
