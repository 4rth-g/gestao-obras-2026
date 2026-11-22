import type {
  ConsultaObrasPlanejamento,
  ConsultaResponsaveisPlanejamento,
} from "../../obras/api.ts";
import type { Atividade, Etapa } from "../entity/tipos.ts";
export type FonteObrasAtividades = ConsultaObrasPlanejamento & ConsultaResponsaveisPlanejamento;
export type HistoricoCadastroAtividade = Readonly<{
  id: string;
  codigoObra: string;
  autorId: string;
  instante: string;
  atividade: Atividade;
}>;
export interface TransacaoAtividades {
  consultarEtapa(codigoObra: string, etapaId: string): Promise<Etapa | undefined>;
  proximoSequencial(codigoObra: string): Promise<number>;
  inserir(codigoObra: string, atividade: Atividade): Promise<void>;
  registrarHistorico(registro: HistoricoCadastroAtividade): Promise<void>;
  listar(codigoObra: string): Promise<readonly Atividade[]>;
}
export interface RepositorioAtividades {
  transacionar<T>(operacao: (tx: TransacaoAtividades) => Promise<T>): Promise<T>;
}
export const REPOSITORIO_ATIVIDADES = Symbol("RepositorioAtividades");
export type DependenciasAtividades = Readonly<{
  repositorio: RepositorioAtividades;
  obras: FonteObrasAtividades;
  gerarId: () => string;
  agora: () => string;
}>;
