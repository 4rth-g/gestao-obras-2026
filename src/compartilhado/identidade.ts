import type { PerfilAcesso } from "./usuario.ts";

/**
 * Situação atual da conta e perfis, lidos da fonte oficial de identidade (Keycloak).
 * Usada por módulos que autorizam sem obra (catálogo de materiais, itens de maquinário).
 * Não expõe nome, e-mail nem credenciais. O provedor fica em servidor/identidade.module.ts.
 */
export const CONSULTA_IDENTIDADE_ATUAL = Symbol("ConsultaIdentidadeAtual");

export interface ConsultaIdentidadeAtual {
  consultar(id: string): Promise<{ ativo: boolean; perfis: readonly PerfilAcesso[] } | undefined>;
}
