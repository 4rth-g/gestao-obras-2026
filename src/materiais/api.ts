// Módulo Materiais e Estoque: o que ele oferece aos outros módulos.
// Outros módulos importam SÓ este arquivo. Veja src/obras/ como exemplo de módulo completo.

export {
  PUBLICADOR_SAIDA_ORCAMENTO,
  type ConsumidorSaidaOrcamento,
  type EventoSaidaMaterialOrcamento,
  type PendenciaApropriacaoSaida,
  type PublicadorSaidaOrcamento,
  type ResultadoReprocessamentoOrcamento,
  type SituacaoPendenciaOrcamento,
} from "./control/integracao-orcamento.ts";
