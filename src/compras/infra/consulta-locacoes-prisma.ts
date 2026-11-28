import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../servidor/prisma.service.ts";
import type { ConsultaLocacoesCompras } from "../control/consulta-locacoes.ts";
@Injectable()
export class ConsultaLocacoesPrisma implements ConsultaLocacoesCompras {
  constructor(private readonly prisma: PrismaService) {}
  async verificarItemPedido(id: string) {
    this.prisma.exigirTransacao();
    const db = this.prisma.executor;
    // O pedido e o item ficam estáveis até o cadastro do equipamento confirmar.
    await db.$queryRaw`SELECT p.id FROM pedido p JOIN item_pedido i ON i.pedido_id=p.id WHERE i.id=${id}::uuid FOR SHARE OF p,i`;
    const item = await db.itemPedido.findUnique({ where: { id }, include: { pedido: true } });
    if (!item) return { tipo: "NaoEncontrado" as const };
    return {
      tipo:
        item.pedido.situacao === "Aprovado" &&
        item.pedido.categoria === "Equipamentos" &&
        item.materialId === null &&
        !!item.descricaoServico
          ? ("Elegivel" as const)
          : ("NaoElegivel" as const),
    };
  }
}
