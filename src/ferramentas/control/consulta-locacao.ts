export type ResultadoConsultaLocacao =
  { tipo: "Elegivel" } | { tipo: "NaoEncontrado" } | { tipo: "NaoElegivel" };

export interface ConsultaLocacao {
  verificarItemPedido(itemPedidoId: string): Promise<ResultadoConsultaLocacao>;
}

export { CONSULTA_LOCACAO_COMPRAS } from "../../compras/api.ts";
export const TRANSACAO_ITENS = Symbol("TransacaoItens");
export interface TransacaoItens {
  executar<T>(f: () => Promise<T>): Promise<T>;
}

export {
  CONSULTA_IDENTIDADE_ATUAL,
  type ConsultaIdentidadeAtual,
} from "../../compartilhado/identidade.ts";
import type { ConsultaIdentidadeAtual } from "../../compartilhado/identidade.ts";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
export async function podeManterMaquinario(
  u: UsuarioAutenticado | undefined,
  identidade: ConsultaIdentidadeAtual,
) {
  if (!u?.id || !u.perfis.some((p) => p === "gestor" || p === "administrador")) return false;
  const atual = await identidade.consultar(u.id);
  return !!atual?.ativo && atual.perfis.some((p) => p === "gestor" || p === "administrador");
}
