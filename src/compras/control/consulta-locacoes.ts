export const CONSULTA_LOCACAO_COMPRAS = Symbol("ConsultaLocacaoCompras");
export interface ConsultaLocacoesCompras {
  verificarItemPedido(id: string): Promise<{ tipo: "Elegivel" | "NaoEncontrado" | "NaoElegivel" }>;
}
