
export type ResultadoConsultaLocacao =
  | { tipo: "Elegivel" }
  | { tipo: "NaoEncontrado" }
  | { tipo: "NaoElegivel" };

export interface ConsultaLocacao {
  verificarItemPedido(
    itemPedidoId: string
  ): Promise<ResultadoConsultaLocacao>;
}
