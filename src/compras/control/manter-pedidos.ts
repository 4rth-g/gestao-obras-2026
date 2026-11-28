import { esquemaAprovarPedido, esquemaEmitirPedido, type Pedido } from "../entity/pedido.ts";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import { paraErrosDeCampo, type ErrosDeCampo } from "../../compartilhado/erros-de-campo.ts";
import type {
  CatalogoCompras,
  ConsultaObrasPlanejamento,
  ContextoObraPlanejamento,
  RegistroCustos,
  RepositorioPedidos,
} from "./contratos-pedidos.ts";
export type ServicosPedidos = {
  repo: RepositorioPedidos;
  obras: ConsultaObrasPlanejamento;
  catalogo: CatalogoCompras;
  custos: RegistroCustos;
};
export type ResultadoPedido =
  | { tipo: "Sucesso"; pedido: Pedido }
  | { tipo: "CamposInvalidos"; erros: ErrosDeCampo }
  | { tipo: "SemPermissao" | "ObraEncerrada" | "NaoEncontrado" | "Conflito" | "FalhaAoGravar" }
  | { tipo: "RegraNegocio"; mensagem: string };
export function podeOperarPedido(c: ContextoObraPlanejamento): boolean {
  return (
    c.usuario.ativo &&
    (c.usuario.administrador || (c.usuario.gestor && c.papeis.includes("Gestor da obra")))
  );
}
export function podeConsultarPedido(c: ContextoObraPlanejamento): boolean {
  return c.usuario.ativo && (c.usuario.administrador || c.usuario.gestor);
}
export function encerrada(c: ContextoObraPlanejamento): boolean {
  return c.situacao === "Concluída" || c.situacao === "Cancelada";
}
export async function emitirPedido(
  s: ServicosPedidos,
  u: UsuarioAutenticado,
  obra: string,
  entrada: unknown,
): Promise<ResultadoPedido> {
  try {
    return await s.repo.transacionar(async () => {
      const c = await s.obras.consultarContexto(obra, u, true);
      if (!c || !podeOperarPedido(c)) return { tipo: "SemPermissao" };
      if (encerrada(c)) return { tipo: "ObraEncerrada" };
      const v = esquemaEmitirPedido.safeParse(entrada);
      if (!v.success) return { tipo: "CamposInvalidos", erros: paraErrosDeCampo(v.error) };
      const d = v.data;
      const impressao = s.repo.imprimir({ obra, autor: u.id, dados: d });
      const antigo = await s.repo.comando(d.chaveComando);
      if (antigo)
        return antigo.obraCodigo === obra &&
          antigo.autorId === u.id &&
          antigo.impressao === impressao
          ? { tipo: "Sucesso", pedido: antigo }
          : { tipo: "Conflito" };
      if (d.prazoEntrega < s.repo.hoje())
        return { tipo: "CamposInvalidos", erros: { prazoEntrega: "Prazo anterior à emissão" } };
      if (!(await s.repo.fornecedorAtivo(d.fornecedorId)))
        return { tipo: "RegraNegocio", mensagem: "Fornecedor inexistente ou inativo" };
      if (d.depositoId && !(await s.catalogo.deposito(d.depositoId, obra)))
        return { tipo: "RegraNegocio", mensagem: "Depósito inativo ou de outra obra" };
      for (const item of d.itens) {
        if (!item.materialId) continue;
        const m = await s.catalogo.material(item.materialId);
        if (!m?.ativo || m.unidade !== item.unidade)
          return {
            tipo: "RegraNegocio",
            mensagem: "Material inativo, inexistente ou unidade divergente do catálogo",
          };
      }
      return { tipo: "Sucesso", pedido: await s.repo.emitir(obra, u.id, d, impressao) };
    });
  } catch {
    return { tipo: "FalhaAoGravar" };
  }
}
export async function aprovarPedido(
  s: ServicosPedidos,
  u: UsuarioAutenticado,
  obra: string,
  id: string,
  entrada: unknown,
): Promise<ResultadoPedido> {
  try {
    return await s.repo.transacionar(async () => {
      const c = await s.obras.consultarContexto(obra, u, true);
      if (!c || !podeOperarPedido(c)) return { tipo: "SemPermissao" };
      if (encerrada(c)) return { tipo: "ObraEncerrada" };
      const v = esquemaAprovarPedido.safeParse(entrada);
      if (!v.success) return { tipo: "CamposInvalidos", erros: paraErrosDeCampo(v.error) };
      const p = await s.repo.buscar(obra, id);
      if (!p) return { tipo: "NaoEncontrado" };
      if (p.situacao === "Aprovado" && p.versao === v.data.versao + 1)
        return { tipo: "Sucesso", pedido: p };
      if (p.versao !== v.data.versao || p.situacao !== "Pendente") return { tipo: "Conflito" };
      if (!(await s.repo.fornecedorAtivo(p.fornecedorId)))
        return { tipo: "RegraNegocio", mensagem: "Fornecedor inativo" };
      // O destino e a aprovação compartilham o commit; qualquer erro reverte ambos.
      await s.custos.comprometer({
        pedidoId: p.id,
        codigoPedido: p.codigo,
        obra,
        categoria: p.categoria,
        valorCentavos: p.valorTotalCentavos,
        data: s.repo.hoje(),
      });
      return { tipo: "Sucesso", pedido: await s.repo.aprovar(p, u.id) };
    });
  } catch {
    return { tipo: "FalhaAoGravar" };
  }
}
