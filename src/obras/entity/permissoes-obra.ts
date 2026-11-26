import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import { PAPEIS_OBRA, type PapelObra } from "./papel-obra.ts";

export const ACOES_OBRA = [
  "Consultar obra",
  "Consultar documento do proprietário",
  "Consultar indicadores de cronograma, custos e controle",
  "Consultar demais indicadores",
  "Consultar histórico",
  "Alterar dados e situação",
  "Manter vínculos e designar gestor",
] as const;

export type AcaoObra = (typeof ACOES_OBRA)[number];

export const PAPEIS_POR_ACAO: Record<AcaoObra, readonly PapelObra[]> = {
  "Consultar obra": PAPEIS_OBRA,
  "Consultar documento do proprietário": ["Gestor da obra", "Cliente"],
  "Consultar indicadores de cronograma, custos e controle": PAPEIS_OBRA,
  "Consultar demais indicadores": PAPEIS_OBRA.filter((papel) => papel !== "Cliente"),
  "Consultar histórico": ["Gestor da obra", "Responsável técnico"],
  "Alterar dados e situação": ["Gestor da obra"],
  "Manter vínculos e designar gestor": ["Gestor da obra"],
};

/** Diz se o usuário pode executar a ação na obra (RF-OBR-37); o papel Gestor da obra só vale com perfil Gestor (RF-OBR-36). */
export function pode(
  usuario: UsuarioAutenticado,
  acao: AcaoObra,
  papeisNaObra: readonly PapelObra[],
): boolean {
  if (usuario.perfis.includes("administrador")) {
    return true;
  }
  const papeisValidos = papeisNaObra.filter(
    (papel) => papel !== "Gestor da obra" || usuario.perfis.includes("gestor"),
  );
  return papeisValidos.some((papel) => PAPEIS_POR_ACAO[acao].includes(papel));
}
