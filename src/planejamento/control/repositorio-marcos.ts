import type { ConsultaObrasPlanejamento } from "../../obras/api.ts";
import type { MarcoPersistido, ApoiosMarcos } from "../entity/esquema-marco.ts";
export interface TransacaoMarcos {
  consultar(obra: string, id: string): Promise<MarcoPersistido | undefined>;
  listar(obra: string): Promise<readonly MarcoPersistido[]>;
  apoios(obra: string): Promise<ApoiosMarcos>;
  temEtapa(obra: string, id: string): Promise<boolean>;
  temAtividade(obra: string, id: string): Promise<boolean>;
  inserir(obra: string, marco: MarcoPersistido): Promise<void>;
  alterar(obra: string, antes: MarcoPersistido, depois: MarcoPersistido): Promise<boolean>;
  sincronizarReferencia(obra: string, marcoId: string, etapaId?: string): Promise<void>;
  registrarHistorico(r: {
    id: string;
    obra: string;
    autorId: string;
    instante: string;
    acao: string;
    antes?: MarcoPersistido;
    depois: MarcoPersistido;
  }): Promise<void>;
}
export interface RepositorioMarcos {
  transacionar<T>(f: (tx: TransacaoMarcos) => Promise<T>): Promise<T>;
}
export const REPOSITORIO_MARCOS = Symbol("RepositorioMarcos");
export type DependenciasMarcos = {
  repositorio: RepositorioMarcos;
  obras: ConsultaObrasPlanejamento;
  gerarId: () => string;
  agora: () => string;
};
