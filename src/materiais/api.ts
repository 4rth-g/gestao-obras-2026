// Módulo Materiais e Estoque: o que ele oferece aos outros módulos.
// Outros módulos importam SÓ este arquivo. Veja src/obras/ como exemplo de módulo completo.

export {};

export { CATALOGO_COMPRAS, type CatalogoCompras } from "./control/catalogo-compras.ts";
export {
  ENTRADA_RECEBIMENTO_COMPRAS,
  type EntradaRecebimentoCompras,
} from "./control/receber-compras.ts";

export { FONTE_DISPONIBILIDADE_MATERIAIS } from "./control/fonte-disponibilidade.ts";
