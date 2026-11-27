// Módulo Orçamento e Custos: o que ele oferece aos outros módulos.
// Outros módulos importam SÓ este arquivo. Veja src/obras/ como exemplo de módulo completo.

export {};

export {
  SITUACOES_CUSTO,
  ORIGENS_CUSTO,
  type SituacaoCusto,
  type OrigemCusto,
  type EventoFinanceiro,
  type Custo,
  type Apropriacao,
  type AlertaFinanceiro,
} from "./entity/esquema-custo.ts";

export type { ResultadoEventoFinanceiro } from "./control/gerenciar-custos.ts";
export type { RecebimentoEventoFinanceiro } from "./boundary/http/integracao-orcamento.service.ts";
export type { IndicadorFinanceiroObra } from "./control/consultar-panorama.ts";
export type { ConsultaIndicadorOrcamento } from "./boundary/http/indicador-orcamento.service.ts";

export const RECEBIMENTO_EVENTO_FINANCEIRO = Symbol("RecebimentoEventoFinanceiro");
export const CONSULTA_INDICADOR_ORCAMENTO = Symbol("ConsultaIndicadorOrcamento");
