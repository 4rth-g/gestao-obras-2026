import { Injectable } from "@nestjs/common";
import { createHash } from "node:crypto";
import { PrismaService } from "../../servidor/prisma.service.ts";
import { decimalDeCentavos, centavosDeDecimal } from "../../compartilhado/decimal-exato.ts";
import type { CustosMedicao } from "../control/custos-medicao.ts";
import { CATEGORIAS_CUSTO } from "../entity/esquema-orcamento.ts";
@Injectable()
export class CustosMedicaoPrisma implements CustosMedicao {
  constructor(private readonly prisma: PrismaService) {}
  async realizar(e: Parameters<CustosMedicao["realizar"]>[0]) {
    this.prisma.exigirTransacao();
    const categoria = e.categoria === "Mão de obra" ? "Mão de Obra" : e.categoria;
    if (
      !CATEGORIAS_CUSTO.some((c) => c === categoria) ||
      !Number.isSafeInteger(e.valorCentavos) ||
      e.valorCentavos < 0
    )
      throw new Error("Medição financeira inválida");
    const db = this.prisma.executor,
      chaveOrigem = `medicao:${e.medicaoId}:aprovacao`,
      impressao = createHash("sha256").update(JSON.stringify(e)).digest("hex");
    const anterior = await db.custo.findUnique({ where: { chaveOrigem } });
    if (anterior) {
      if (anterior.impressao !== impressao) throw new Error("Medição divergente");
      return;
    }
    if (e.pedidoId) {
      await db.$queryRaw`SELECT id FROM custo WHERE pedido_id=${e.pedidoId}::uuid AND situacao='Comprometido' FOR UPDATE`;
      const compromisso = await db.custo.findUnique({
        where: { chaveOrigem: `pedido:${e.pedidoId}:aprovacao` },
      });
      if (!compromisso || compromisso.obraCodigo !== e.obra || compromisso.categoria !== categoria)
        throw new Error("Pedido incompatível");
      const saldo = centavosDeDecimal(compromisso.valor.toString()) - e.valorCentavos;
      if (saldo < 0) throw new Error("Medição excede compromisso");
      await db.custo.update({
        where: { id: compromisso.id },
        data: { valor: decimalDeCentavos(saldo) },
      });
    }
    await db.custo.create({
      data: {
        codigo: `CME-${e.medicaoId}`,
        chaveOrigem,
        impressao,
        origem: "Controle",
        obraCodigo: e.obra,
        etapaId: e.etapaId,
        atividadeId: e.atividadeId,
        pedidoId: e.pedidoId,
        categoria,
        situacao: "Realizado",
        valor: decimalDeCentavos(e.valorCentavos),
        dataFato: new Date(`${e.data}T00:00:00Z`),
      },
    });
  }
}
