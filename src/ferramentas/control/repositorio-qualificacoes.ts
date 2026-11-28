export const REPOSITORIO_QUALIFICACOES = Symbol("RepositorioQualificacoesFER");

// UC-FER-01 / RF-FER-02 — Qualificações exigidas pelo equipamento.
export interface RepositorioQualificacoes {
  buscarTipoItem(itemId: string): Promise<"ferramenta" | "equipamento" | null>;

  incluir(itemId: string, qualificacaoId: string): Promise<boolean>;

  remover(itemId: string, qualificacaoId: string): Promise<boolean>;

  listar(itemId: string): Promise<string[]>;
}

// Contrato de consulta ao módulo PES.
export interface ConsultaQualificacoesPES {
  existeQualificacao(qualificacaoId: string): Promise<boolean>;
}

// Token temporário para a futura consulta pública do PES.
export { CONSULTA_QUALIFICACOES_PESSOAS as CONSULTA_QUALIFICACOES_PES_FER } from "../../pessoas/api.ts";
