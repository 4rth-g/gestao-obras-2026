export const CATALOGO_COMPRAS = Symbol("CatalogoCompras");
/** Consulta oficial dentro da transação de Compras; estabiliza catálogo e depósito. */
export interface CatalogoCompras {
  material(id: string): Promise<{ id: string; unidade: string; ativo: boolean } | undefined>;
  deposito(id: string, obra: string): Promise<boolean>;
}
