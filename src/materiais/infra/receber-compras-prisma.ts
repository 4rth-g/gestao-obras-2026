import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../servidor/prisma.service.ts";
import { decimalDeCentavos, unidades4 } from "../../compartilhado/decimal-exato.ts";
import type { EntradaRecebimentoCompras, EventoEntradaCompra } from "../control/receber-compras.ts";
@Injectable()
export class ReceberComprasPrisma implements EntradaRecebimentoCompras {
  constructor(private readonly prisma: PrismaService) {}
  async receber(e: EventoEntradaCompra) {
    this.prisma.exigirTransacao();
    const db = this.prisma.executor;
    await db.$queryRaw`SELECT id FROM deposito WHERE id=${e.depositoId}::uuid FOR SHARE`;
    const deposito = await db.deposito.findFirst({
      where: { id: e.depositoId, obraCodigo: e.obra, ativo: true },
    });
    if (!deposito) throw new Error("Depósito de recebimento indisponível");
    // Ordem estável também evita ciclos de bloqueio entre materiais do mesmo lote.
    for (const item of [...e.itens].sort(
      (a, b) => a.materialId.localeCompare(b.materialId) || a.itemId.localeCompare(b.itemId),
    )) {
      if (unidades4(item.quantidade) <= 0n) throw new Error("Quantidade inválida");
      const chaveOrigem = `recebimento:${e.recebimentoId}:item:${item.itemId}`;
      const antigo = await db.movimentacao.findUnique({ where: { chaveOrigem } });
      if (antigo) {
        if (
          antigo.obraCodigo !== e.obra ||
          antigo.materialId !== item.materialId ||
          antigo.depositoOrigemId !== e.depositoId ||
          antigo.custoAquisicaoId !== e.custoId ||
          antigo.valorAquisicao?.toFixed(2) !== decimalDeCentavos(item.valorCentavos) ||
          unidades4(antigo.quantidade.toString()) !== unidades4(item.quantidade)
        )
          throw new Error("Entrada divergente");
        continue;
      }
      const saldo = await db.depositoMaterial.upsert({
        where: { depositoId_materialId: { depositoId: e.depositoId, materialId: item.materialId } },
        create: {
          depositoId: e.depositoId,
          materialId: item.materialId,
          saldoFisico: item.quantidade,
        },
        update: { saldoFisico: { increment: item.quantidade } },
      });
      await db.movimentacao.create({
        data: {
          chaveOrigem,
          custoAquisicaoId: e.custoId,
          valorAquisicao: decimalDeCentavos(item.valorCentavos),
          obraCodigo: e.obra,
          tipo: "Entrada",
          depositoOrigemId: e.depositoId,
          materialId: item.materialId,
          quantidade: item.quantidade,
          saldoResultante: saldo.saldoFisico,
          responsavelId: e.autorId,
          observacao: `Recebimento ${e.recebimentoId}`,
        },
      });
    }
  }
}
