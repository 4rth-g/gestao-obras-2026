import type { ConsultaObrasPlanejamento } from "../../obras/api.ts";
import type { Etapa } from "../entity/tipos.ts";

export type { ConsultaObrasPlanejamento } from "../../obras/api.ts";

export type RegistroCadastroEtapa = Readonly<{
  id: string;
  codigoObra: string;
  autorId: string;
  etapa: Etapa;
  instante: string;
}>;

export interface TransacaoEtapas {
  existeNome(codigoObra: string, nomeNormalizado: string): Promise<boolean>;
  proximoSequencial(codigoObra: string): Promise<number>;
  inserir(codigoObra: string, etapa: Etapa, nomeNormalizado: string): Promise<void>;
  registrarHistorico(registro: RegistroCadastroEtapa): Promise<void>;
  listar(codigoObra: string): Promise<readonly Etapa[]>;
}

export interface RepositorioEtapas {
  /** Callback e fonte oficial de Obras compartilham a mesma transação e seus bloqueios. */
  transacionar<T>(operacao: (transacao: TransacaoEtapas) => Promise<T>): Promise<T>;
}

export type DependenciasCadastroEtapa = Readonly<{
  repositorio: RepositorioEtapas;
  obras: ConsultaObrasPlanejamento;
  gerarId: () => string;
  agora: () => string;
}>;

export const REPOSITORIO_ETAPAS = Symbol("RepositorioEtapas");
