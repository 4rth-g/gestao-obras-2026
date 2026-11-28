import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import type { ConsultaObrasPlanejamento } from "./fonte-obras.ts";
import type {
  ConsultaPlanejamento,
  RecebimentoControlePlanejamento,
  RegistroReferenciasEtapa,
} from "./fonte-planejamento.ts";
import type { RecebimentoOcorrenciasPessoas } from "./fonte-pessoas.ts";
import type {
  Ocorrencia,
  DadosOcorrencia,
  HistoricoOcorrencia,
  EvidenciaOcorrencia,
} from "../entity/ocorrencia.ts";
export const REPOSITORIO_OCORRENCIAS = Symbol("RepositorioOcorrencias");
import type { RecebimentoAlertasFinanceiros } from "../../orcamento/api.ts";
export {
  RECEBIMENTO_ALERTAS_FINANCEIROS_CONTROLE,
  type RecebimentoAlertasFinanceiros,
} from "../../orcamento/api.ts";
export type DestinoOcorrencia = "Planejamento" | "Pessoas" | "Orçamento";
export type EntregaOcorrencia = {
  id: string;
  ocorrenciaId: string;
  obra: string;
  destino: DestinoOcorrencia;
  usuario: UsuarioAutenticado;
  evento: unknown;
  tentativas: number;
  entregue: boolean;
};
export interface RepositorioOcorrencias {
  entregas(obra: string): Promise<EntregaOcorrencia[]>;
  pendentes(): Promise<EntregaOcorrencia[]>;
  agendar(
    ocorrenciaId: string,
    obra: string,
    destino: DestinoOcorrencia,
    usuario: UsuarioAutenticado,
    evento: unknown,
  ): Promise<EntregaOcorrencia>;
  entregue(id: string): Promise<void>;
  adiar(id: string): Promise<void>;
  tentar<T>(operacao: () => Promise<T>): Promise<T>;
  transacionar<T>(f: () => Promise<T>): Promise<T>;
  imprimir(v: string): string;
  agora(): string;
  hoje(): string;
  listar(obra: string): Promise<Ocorrencia[]>;
  comando(chave: string): Promise<Ocorrencia | undefined>;
  inserir(obra: string, autor: string, d: DadosOcorrencia, impressao: string): Promise<Ocorrencia>;
  mudar(ocorrencia: Ocorrencia, situacao: Ocorrencia["situacao"], autor: string): Promise<void>;
  historico(obra: string): Promise<HistoricoOcorrencia[]>;
  evidencias(obra: string): Promise<EvidenciaOcorrencia[]>;
  anexar(d: Omit<EvidenciaOcorrencia, "registradaEm">): Promise<EvidenciaOcorrencia>;
}
export type ServicosOcorrencia = {
  repo: RepositorioOcorrencias;
  obras: ConsultaObrasPlanejamento;
  plano: ConsultaPlanejamento;
  planejamento: RecebimentoControlePlanejamento;
  pessoas: RecebimentoOcorrenciasPessoas;
  referencias: RegistroReferenciasEtapa;
  financeiro?: RecebimentoAlertasFinanceiros;
};
export const ARQUIVOS_EVIDENCIA = Symbol("ArquivosEvidencia");
export interface ArquivosEvidencia {
  limite: number;
  bucket: string;
  hash(b: Uint8Array): string;
  id(): string;
  gravar(chave: string, b: Uint8Array, mime: string): Promise<void>;
  apagar(chave: string): Promise<void>;
  ler(chave: string): Promise<Uint8Array>;
}
