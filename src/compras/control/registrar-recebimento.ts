import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import { decimal4, totalItemCentavos, unidades4 } from "../../compartilhado/decimal-exato.ts";
import { paraErrosDeCampo } from "../../compartilhado/erros-de-campo.ts";
import type { EntradaRecebimentoCompras } from "./contratos-pedidos.ts";
import {
  encerrada,
  podeOperarPedido,
  type ResultadoPedido,
  type ServicosPedidos,
} from "./manter-pedidos.ts";
import { esquemaReceberPedido, type Recebimento } from "../entity/recebimento.ts";
export async function registrarRecebimento(
  s: ServicosPedidos & { estoque: EntradaRecebimentoCompras },
  u: UsuarioAutenticado,
  obra: string,
  id: string,
  entrada: unknown,
): Promise<ResultadoPedido & { recebimento?: Recebimento }> {
  try {
    return await s.repo.transacionar(async () => {
      const c = await s.obras.consultarContexto(obra, u, true);
      if (!c || !podeOperarPedido(c)) return { tipo: "SemPermissao" };
      if (encerrada(c)) return { tipo: "ObraEncerrada" };
      const v = esquemaReceberPedido.safeParse(entrada);
      if (!v.success) return { tipo: "CamposInvalidos", erros: paraErrosDeCampo(v.error) };
      const d = v.data,
        p = await s.repo.buscar(obra, id);
      if (!p) return { tipo: "NaoEncontrado" };
      const impressao = s.repo.imprimir({ obra, pedido: id, autor: u.id, dados: d });
      const anterior = await s.repo.recebimentoComando(d.chaveComando);
      if (anterior)
        return anterior.pedidoId === id &&
          anterior.autorId === u.id &&
          anterior.impressao === impressao
          ? { tipo: "Sucesso", pedido: p, recebimento: anterior }
          : { tipo: "Conflito" };
      if (p.versao !== d.versao || !["Aprovado", "Recebido parcialmente"].includes(p.situacao))
        return { tipo: "Conflito" };
      if (!p.depositoId)
        return { tipo: "RegraNegocio", mensagem: "Pedido sem itens de material para receber" };
      let valorCentavos = 0;
      const itens: {
        itemId: string;
        materialId: string;
        quantidade: string;
        valorCentavos: number;
      }[] = [];
      for (const i of d.itens) {
        const item = p.itens.find((j) => j.id === i.itemId);
        if (!item?.materialId)
          return {
            tipo: "RegraNegocio",
            mensagem: "Recebimento aceita somente itens de material deste pedido",
          };
        const nova = unidades4(item.quantidadeRecebida) + unidades4(i.quantidade);
        if (nova > unidades4(item.quantidade))
          return { tipo: "RegraNegocio", mensagem: "Quantidade recebida superior à pendente" };
        // Diferença de totais cumulativos evita acumular centavos extras em recebimentos fracionados.
        const valorItemCentavos =
          totalItemCentavos(decimal4(nova), item.precoUnitario) -
          totalItemCentavos(item.quantidadeRecebida, item.precoUnitario);
        valorCentavos += valorItemCentavos;
        if (!Number.isSafeInteger(valorCentavos))
          throw new Error("Recebimento excede limite monetário");
        itens.push({
          itemId: item.id,
          materialId: item.materialId,
          quantidade: i.quantidade,
          valorCentavos: valorItemCentavos,
        });
      }
      const recebimento = await s.repo.receber(p, u.id, d, impressao);
      const custoId = await s.custos.realizarRecebimento({
        pedidoId: id,
        codigoPedido: p.codigo,
        obra,
        categoria: p.categoria,
        valorCentavos,
        data: s.repo.hoje(),
        recebimentoId: recebimento.id,
      });
      await s.estoque.receber({
        custoId,
        recebimentoId: recebimento.id,
        obra,
        depositoId: p.depositoId,
        autorId: u.id,
        itens,
      });
      const atualizado = await s.repo.buscar(obra, id);
      if (!atualizado) throw new Error("Pedido ausente após recebimento");
      return { tipo: "Sucesso", pedido: atualizado, recebimento };
    });
  } catch {
    return { tipo: "FalhaAoGravar" };
  }
}
