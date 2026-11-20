import type {
  ConsultaObrasPlanejamento,
  ConsultaResponsaveisPlanejamento,
} from "../../obras/api.ts";
import type { PlanoExecucao, LinhaBase, ContextoValidacaoPlano } from "../entity/tipos.ts";
export type EstadoLinhaBase = { plano: PlanoExecucao; ultimoNumero: number };
export interface TransacaoLinhasBase {
  estado(obra: string): Promise<EstadoLinhaBase>;
  listar(obra: string): Promise<readonly Omit<LinhaBase, "plano">[]>;
  consultar(obra: string, id: string): Promise<LinhaBase | undefined>;
  inserir(obra: string, linha: LinhaBase, historicoId: string): Promise<void>;
}
export interface RepositorioLinhasBase {
  transacionar<T>(f: (tx: TransacaoLinhasBase) => Promise<T>): Promise<T>;
}
export const REPOSITORIO_LINHAS_BASE = Symbol("RepositorioLinhasBase");
export type ServicosLinhasBase = {
  repositorio: RepositorioLinhasBase;
  obras: ConsultaObrasPlanejamento & ConsultaResponsaveisPlanejamento;
  gerarId: () => string;
  agora: () => string;
  revisar: (estado: EstadoLinhaBase, contexto: ContextoValidacaoPlano) => string;
};
