import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import type { ConsultaObrasPlanejamento } from "./fonte-obras.ts";
import type { ConsultaPlanejamento, RegistroReferenciasEtapa } from "./fonte-planejamento.ts";
import type { ArquivosEvidencia } from "./contratos-ocorrencia.ts";
import type {
  ArquivoMedicao,
  DadosSolicitacaoMedicao,
  EvidenciaMedicao,
  Medicao,
} from "../entity/medicao.ts";

export const REPOSITORIO_MEDICOES = Symbol("RepositorioMedicoes");
export { CONSULTA_PEDIDOS as CONSULTA_PEDIDOS_MEDICAO } from "../../compras/api.ts";
/** Adaptador futuro deve consultar a fonte oficial pela api.ts de Compras, na
 * transação da origem, estabilizando o pedido até a confirmação da medição. */
export interface ConsultaPedidosMedicao {
  consultar(
    u: UsuarioAutenticado,
    obra: string,
    id: string,
  ): Promise<
    | {
        id: string;
        obra: string;
        situacao: string;
        temServico: boolean;
      }
    | undefined
  >;
}
export interface RepositorioMedicoes {
  transacionar<T>(f: () => Promise<T>): Promise<T>;
  imprimir(s: string): string;
  comando(chave: string): Promise<Medicao | undefined>;
  listar(obra: string): Promise<Medicao[]>;
  preparados(obra: string, preparacao: string, autor: string): Promise<ArquivoMedicao[]>;
  arquivoComando(chave: string): Promise<ArquivoMedicao | undefined>;
  preparar(d: ArquivoMedicao): Promise<void>;
  inserir(
    obra: string,
    autor: string,
    d: DadosSolicitacaoMedicao,
    impressao: string,
  ): Promise<Medicao>;
  vincular(medicao: Medicao, arquivos: ArquivoMedicao[]): Promise<void>;
  evidencias(obra: string): Promise<EvidenciaMedicao[]>;
}
export type ServicosMedicao = {
  repo: RepositorioMedicoes;
  obras: ConsultaObrasPlanejamento;
  plano: ConsultaPlanejamento;
  referencias: RegistroReferenciasEtapa;
  arquivos: ArquivosEvidencia;
  pedidos?: ConsultaPedidosMedicao;
};
