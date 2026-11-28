// Módulo Compras e Fornecedores: o que ele oferece aos outros módulos.
// Outros módulos importam SÓ este arquivo. Veja src/obras/ como exemplo de módulo completo.

export {};

export { CONSULTA_PEDIDOS, type ConsultaPedidos } from "./control/contratos-pedidos.ts";
export {
  REFERENCIAS_MATERIAIS_COMPRAS,
  type ReferenciasMateriaisCompras,
} from "./control/contratos-pedidos.ts";

export {
  CONSULTA_TRANSPORTADORES,
  type ConsultaTransportadores,
} from "./control/consulta-transportadores.ts";

export {
  CONSULTA_LOCACAO_COMPRAS,
  type ConsultaLocacoesCompras,
} from "./control/consulta-locacoes.ts";
