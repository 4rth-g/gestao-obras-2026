import type { ConsultaObrasPlanejamento } from "../../obras/api.ts";
import type { Atividade } from "../entity/tipos.ts";
import type { DependenciaPersistida } from "../entity/esquema-dependencia.ts";
export interface TransacaoDependencias {
  /** Bloqueio compartilhado da Obra estabiliza a leitura de Atividades e relações. */
  plano(
    obra: string,
  ): Promise<{ atividades: readonly Atividade[]; dependencias: readonly DependenciaPersistida[] }>;
  inserir(obra: string, d: DependenciaPersistida): Promise<void>;
  alterar(
    obra: string,
    antes: DependenciaPersistida,
    depois: DependenciaPersistida,
  ): Promise<boolean>;
  excluir(obra: string, antes: DependenciaPersistida): Promise<boolean>;
  registrarHistorico(r: {
    id: string;
    obra: string;
    autorId: string;
    instante: string;
    acao: string;
    antes?: DependenciaPersistida;
    depois?: DependenciaPersistida;
  }): Promise<void>;
}
export interface RepositorioDependencias {
  transacionar<T>(f: (tx: TransacaoDependencias) => Promise<T>): Promise<T>;
}
export const REPOSITORIO_DEPENDENCIAS = Symbol("RepositorioDependencias");
export type ServicosDependencias = {
  repositorio: RepositorioDependencias;
  obras: ConsultaObrasPlanejamento;
  gerarId: () => string;
  agora: () => string;
};
