import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import type { DadosEmitirPedido, Pedido } from "../entity/pedido.ts";
import type { DadosRecebimento, Recebimento } from "../entity/recebimento.ts";
export {
  CONSULTA_OBRAS_PLANEJAMENTO,
  type ConsultaObrasPlanejamento,
  type ContextoObraPlanejamento,
} from "../../obras/api.ts";
export { CATALOGO_COMPRAS, type CatalogoCompras } from "../../materiais/api.ts";
export {
  ENTRADA_RECEBIMENTO_COMPRAS,
  type EntradaRecebimentoCompras,
} from "../../materiais/api.ts";
export { REGISTRO_CUSTOS, type RegistroCustos } from "../../orcamento/api.ts";

export const REPOSITORIO_PEDIDOS = Symbol("RepositorioPedidos");
export interface RepositorioPedidos {
  transacionar<T>(f: () => Promise<T>): Promise<T>;
  hoje(): string;
  imprimir(d: unknown): string;
  buscar(obra: string, id: string): Promise<Pedido | undefined>;
  comando(chave: string): Promise<Pedido | undefined>;
  listar(obra: string): Promise<Pedido[]>;
  fornecedorAtivo(id: string): Promise<boolean>;
  emitir(obra: string, autor: string, d: DadosEmitirPedido, impressao: string): Promise<Pedido>;
  aprovar(pedido: Pedido, autor: string): Promise<Pedido>;
  recebimentoComando(chave: string): Promise<Recebimento | undefined>;
  receber(p: Pedido, autor: string, d: DadosRecebimento, impressao: string): Promise<Recebimento>;
}
export const CONSULTA_PEDIDOS = Symbol("ConsultaPedidos");
export const REFERENCIAS_MATERIAIS_COMPRAS = Symbol("ReferenciasMateriaisCompras");
export interface ReferenciasMateriaisCompras {
  materialEmPedido(id: string): Promise<boolean>;
}
export interface ConsultaPedidos {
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
