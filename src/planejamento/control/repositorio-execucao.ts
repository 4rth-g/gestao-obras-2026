import type { ConsultaObrasPlanejamento } from "../../obras/api.ts";
import type { PlanoExecucao, Atividade } from "../entity/tipos.ts";
import type { AtualizacaoPersistida } from "../entity/esquema-execucao.ts";
export interface TransacaoExecucao {
  plano(obra: string): Promise<PlanoExecucao>;
  historico(obra: string, atividadeId: string): Promise<readonly AtualizacaoPersistida[]>;
  gravar(
    obra: string,
    antes: Atividade,
    depois: Atividade,
    registro: AtualizacaoPersistida,
    historicoId: string,
  ): Promise<boolean>;
}
export interface RepositorioExecucao {
  transacionar<T>(f: (tx: TransacaoExecucao) => Promise<T>): Promise<T>;
}
export const REPOSITORIO_EXECUCAO = Symbol("RepositorioExecucao");
export type ServicosExecucao = {
  repositorio: RepositorioExecucao;
  obras: ConsultaObrasPlanejamento;
  gerarId: () => string;
  agora: () => string;
  hoje: () => string;
};
