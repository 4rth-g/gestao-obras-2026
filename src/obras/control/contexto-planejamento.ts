import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";

/** Contrato de leitura da fonte oficial de Obra, identidade e vínculos (RI-05). */
export const SITUACOES_OBRA = [
  "Em planejamento",
  "Em execução",
  "Paralisada",
  "Concluída",
  "Cancelada",
] as const;
export type SituacaoObra = (typeof SITUACOES_OBRA)[number];

export const PAPEIS_OBRA = [
  "Gestor da obra",
  "Responsável técnico",
  "Responsável financeiro",
  "Integrante da equipe",
  "Cliente",
] as const;
export type PapelObra = (typeof PAPEIS_OBRA)[number];

export type ContextoObraPlanejamento = Readonly<{
  codigo: string;
  nome: string;
  inicioPrevisto: string;
  terminoPrevisto: string;
  situacao: SituacaoObra;
  usuario: Readonly<{ id: string; ativo: boolean; administrador: boolean; gestor: boolean }>;
  papeis: readonly PapelObra[];
}>;

export interface ConsultaObrasPlanejamento {
  /** Com bloquear=true, mantém situação, datas, conta e vínculos sob bloqueio até o commit. */
  consultarContexto(
    codigo: string,
    usuario: UsuarioAutenticado,
    bloquear: boolean,
  ): Promise<ContextoObraPlanejamento | undefined>;
  listarContextos(usuario: UsuarioAutenticado): Promise<readonly ContextoObraPlanejamento[]>;
}

export const CONSULTA_OBRAS_PLANEJAMENTO = Symbol("ConsultaObrasPlanejamento");

/** Identidade é o sub do Keycloak; nomes não são inventados ou duplicados no Planejamento. */
export type ResponsavelPlanejamento = Readonly<{ id: string; papeis: readonly PapelObra[] }>;
export interface ConsultaResponsaveisPlanejamento {
  listarResponsaveis(
    codigo: string,
    bloquear: boolean,
  ): Promise<readonly ResponsavelPlanejamento[]>;
}
