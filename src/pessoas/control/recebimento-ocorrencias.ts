import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
export const RECEBIMENTO_OCORRENCIAS_PESSOAS = Symbol("RecebimentoOcorrenciasPessoas");
export interface RecebimentoOcorrenciasPessoas {
  /** Porta interna de CTL: exige transação de origem ativa; recusa lança erro para abortar a origem.
   * CTL garante que a ocorrência existe e que seus dados, autoria e vínculo correspondem ao evento.
   * CTL-01 produz o evento; a FK composta confere a origem nas novas inserções.
   */
  receber(
    usuario: UsuarioAutenticado,
    evento: unknown,
  ): Promise<{ tipo: "SolicitacaoRecebida"; id: string }>;
}
