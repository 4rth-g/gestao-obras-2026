import type { Etapa, Atividade } from "../entity/tipos.ts";
import type { FonteObrasAtividades } from "./repositorio-atividades.ts";
export interface TransacaoManutencao {
  consultarEtapa(obra: string, id: string): Promise<Etapa | undefined>;
  consultarAtividade(obra: string, id: string): Promise<Atividade | undefined>;
  atividadesDaEtapa(obra: string, id: string): Promise<readonly Atividade[]>;
  existeNomeEtapa(obra: string, nome: string, excetoId: string): Promise<boolean>;
  temReferenciaEtapa(obra: string, id: string): Promise<boolean>;
  alterarEtapa(obra: string, anterior: Etapa, nova: Etapa): Promise<boolean>;
  alterarAtividade(obra: string, anterior: Atividade, nova: Atividade): Promise<boolean>;
  excluirEtapa(obra: string, etapa: Etapa): Promise<"Excluida" | "Referenciada" | "Conflito">;
  registrarHistorico(registro: {
    id: string;
    obra: string;
    autorId: string;
    instante: string;
    acao: string;
    antes: Etapa | Atividade;
    depois?: Etapa | Atividade;
  }): Promise<void>;
}
export interface RepositorioManutencao {
  transacionar<T>(operacao: (tx: TransacaoManutencao) => Promise<T>): Promise<T>;
}
export const REPOSITORIO_MANUTENCAO = Symbol("RepositorioManutencao");
export type DependenciasManutencao = {
  repositorio: RepositorioManutencao;
  obras: FonteObrasAtividades;
  gerarId: () => string;
  agora: () => string;
};
