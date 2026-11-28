import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import { CONSULTA_OBRAS_PLANEJAMENTO, type ConsultaObrasPlanejamento } from "../../obras/api.ts";

// UC-FER-01 / T-FER-1 — Autorização do catálogo conforme ERS.
export async function podeListarItens(
  usuario: UsuarioAutenticado,
  obras: ConsultaObrasPlanejamento,
): Promise<boolean> {
  if (!usuario.id) return false;

  if (usuario.perfis.includes("administrador") || usuario.perfis.includes("gestor")) {
    return true;
  }

  const contextos = await obras.listarContextos(usuario);

  return contextos.some(
    (contexto) =>
      contexto.usuario.ativo &&
      contexto.papeis.some(
        (papel) => papel === "Gestor da obra" || papel === "Integrante da equipe",
      ),
  );
}
// UC-FER-01 / T-FER-1 — Reutilizar a consulta pública de Obras.
export const AUTORIZACAO_LISTAGEM_ITENS = CONSULTA_OBRAS_PLANEJAMENTO;

export type AutorizacaoListagemItens = ConsultaObrasPlanejamento;
