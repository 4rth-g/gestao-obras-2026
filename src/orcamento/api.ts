// Módulo Orçamento e Custos: o que ele oferece aos outros módulos.
// Outros módulos importam SÓ este arquivo. Veja src/obras/ como exemplo de módulo completo.

export {};

export {
  REGISTRO_CUSTOS,
  type RegistroCustos,
  type CompromissoPedido,
} from "./control/registro-custos.ts";

export { CUSTOS_MEDICAO, type CustosMedicao } from "./control/custos-medicao.ts";

export {
  RECEBIMENTO_SAIDAS_MATERIAIS,
  type RecebimentoSaidasMateriais,
  type ConsumoMaterialFinanceiro,
} from "./control/saida-material.ts";

export {
  RECEBIMENTO_ALERTAS_FINANCEIROS_CONTROLE,
  type RecebimentoAlertasFinanceiros,
} from "./control/alertas-controle.ts";
