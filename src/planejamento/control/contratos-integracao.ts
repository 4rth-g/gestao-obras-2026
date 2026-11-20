import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import type { ConsultaObrasPlanejamento } from "../../obras/api.ts";
import type { PlanoExecucao } from "../entity/tipos.ts";
import type { AtualizacaoPersistida } from "../entity/esquema-execucao.ts";
import type {
  EventoControle,
  ConfirmacaoEvento,
  ImpedimentoControle,
  OrigemRecursos,
} from "../entity/esquema-integracao.ts";
import type { TransacaoExecucao } from "./repositorio-execucao.ts";
export interface TransacaoIntegracao {
  plano(obra: string): Promise<PlanoExecucao>;
  recebido(
    tipo: EventoControle["tipo"],
    chave: string,
  ): Promise<{ impressao: string; resultado: ConfirmacaoEvento } | undefined>;
  guardar(
    evento: EventoControle,
    impressao: string,
    resultado: ConfirmacaoEvento,
    id: string,
  ): Promise<void>;
  gravarProgresso: TransacaoExecucao["gravar"];
  gravarImpedimento(i: ImpedimentoControle, historicoId: string): Promise<void>;
  listarImpedimentos(obra: string): Promise<readonly ImpedimentoControle[]>;
}
export interface RepositorioIntegracao {
  transacionar<T>(f: (tx: TransacaoIntegracao) => Promise<T>): Promise<T>;
}
export const REPOSITORIO_INTEGRACAO = Symbol("RepositorioIntegracaoPlanejamento");
export type ServicosIntegracao = {
  repositorio: RepositorioIntegracao;
  obras: ConsultaObrasPlanejamento;
  gerarId: () => string;
  agora: () => string;
  imprimir: (evento: EventoControle, autorId: string) => string;
};
export const RECEBIMENTO_CONTROLE_PLANEJAMENTO = Symbol("RecebimentoControlePlanejamento");
export interface RecebimentoControlePlanejamento {
  /** Somente chamada interna, dentro da transação da origem. Falha rejeita a Promise e deve abortar a origem. */
  preparar(usuario: UsuarioAutenticado, obra: string): Promise<void>;
  receber(usuario: UsuarioAutenticado, evento: unknown): Promise<ConfirmacaoEvento>;
}
export const FONTES_DISPONIBILIDADE_PLANEJAMENTO = Symbol("FontesDisponibilidadePlanejamento");
export type PedidoDisponibilidade = {
  obra: string;
  atividades: readonly { id: string; inicioPlanejado: string; terminoPlanejado: string }[];
};
/** Porta do consumidor. A fonte oficial fornece implementação de leitura; PEX não reserva nem aloca. */
export interface FonteDisponibilidade {
  origem: OrigemRecursos;
  consultar(pedido: PedidoDisponibilidade, sinal: AbortSignal): Promise<unknown>;
}
export type AtualizacaoControle = AtualizacaoPersistida;
