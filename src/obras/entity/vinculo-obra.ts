import type { PerfilAcesso } from "../../compartilhado/usuario.ts";
import type { PapelObra } from "./papel-obra.ts";

/**
 * Vínculo vigente (não revogado) de um usuário com a obra: VinculoObra da figura 1 da P2.
 * Desvio declarado: o estaVigente() da figura é resolvido na consulta (revogadoEm nulo),
 * então o repositório só devolve vínculos vigentes e o tipo não carrega revogadoEm.
 */
export type VinculoObra = { id: string; usuarioId: string; papel: PapelObra };

/** O que as regras precisam saber do usuário a vincular. */
type UsuarioAlvo = { id: string; ativo: boolean; perfis: readonly PerfilAcesso[] };

/** Motivo da recusa de uma vinculação (UC-OBR-06, passo 2), ou undefined se ela é válida. */
export function recusaDaVinculacao(
  vigentes: readonly VinculoObra[],
  alvo: UsuarioAlvo,
  papel: PapelObra,
): "UsuarioInativo" | "VinculoRepetido" | "GestorSemPerfil" | undefined {
  if (!alvo.ativo) return "UsuarioInativo"; // RF-OBR-29: só usuário com conta ativa
  if (vigentes.some((vinculo) => vinculo.usuarioId === alvo.id && vinculo.papel === papel)) {
    return "VinculoRepetido"; // A3, RF-OBR-30
  }
  const temPerfilGestor = alvo.perfis.includes("gestor") || alvo.perfis.includes("administrador");
  if (papel === "Gestor da obra" && !temPerfilGestor) return "GestorSemPerfil"; // A4, RF-OBR-31
  return undefined;
}

/** O vínculo de Gestor da obra do gestor responsável não pode ser revogado (A1, RF-OBR-33). */
export function eVinculoDoGestorResponsavel(vinculo: VinculoObra, gestorId: string | null) {
  return vinculo.papel === "Gestor da obra" && vinculo.usuarioId === gestorId;
}

/** Quem pode ser designado gestor responsável: Gestores da obra, exceto o atual (A2, RF-OBR-34). */
export function candidatosAGestor(vigentes: readonly VinculoObra[], gestorId: string | null) {
  return vigentes
    .filter((vinculo) => vinculo.papel === "Gestor da obra" && vinculo.usuarioId !== gestorId)
    .map((vinculo) => vinculo.usuarioId);
}
