import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
export const CONSULTA_OPERADORES_PESSOAS = Symbol("ConsultaOperadoresPessoas");
export const CONSULTA_QUALIFICACOES_PESSOAS = Symbol("ConsultaQualificacoesPessoas");
export interface ConsultaOperadoresPessoas {
  listar(u: UsuarioAutenticado, obra: string): Promise<{ id: string; nome: string }[]>;
}
/** Tipos de qualificação existentes na fonte oficial de Pessoas, sem duplicar CPF/diária. */
export interface ConsultaQualificacoesPessoas {
  existeQualificacao(tipo: string): Promise<boolean>;
}
