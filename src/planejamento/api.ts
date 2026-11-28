// Contrato público inicial. Regras puras não substituem casos de uso com autorização e persistência.
export type {
  Atividade,
  AtualizacaoProgresso,
  ComandoProgresso,
  ContextoValidacaoPlano,
  DataISO,
  Dependencia,
  Etapa,
  LinhaBase,
  Marco,
  PlanoExecucao,
  ProblemaPlano,
  SituacaoAtividade,
} from "./entity/tipos.ts";

export { calcularIndicadoresPlano } from "./entity/progresso.ts";

export {
  REGISTRO_REFERENCIAS_ETAPA,
  type RegistroReferenciasEtapa,
  type ReferenciaEtapa,
} from "./control/referencias-etapa.ts";

export {
  CONSULTA_PLANEJAMENTO,
  type ConsultaPlanejamento,
  type ReferenciaEtapaEap,
  type ReferenciaAtividadeEap,
  type ResultadoReferenciasEap,
} from "./control/consulta-publica.ts";

export {
  RECEBIMENTO_CONTROLE_PLANEJAMENTO,
  FONTES_DISPONIBILIDADE_PLANEJAMENTO,
  type RecebimentoControlePlanejamento,
  type FonteDisponibilidade,
  type PedidoDisponibilidade,
} from "./control/contratos-integracao.ts";

export type {
  EventoControle,
  ConfirmacaoEvento,
  ImpedimentoRecurso,
  OrigemRecursos,
} from "./entity/esquema-integracao.ts";

export { somarDiasUteis } from "./entity/calendario.ts";
