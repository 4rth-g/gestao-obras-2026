import { Injectable } from "@nestjs/common";
import { createHash } from "node:crypto";
import { PrismaService } from "../../servidor/prisma.service.ts";
import { decimal4, decimalDeCentavos, unidades4 } from "../../compartilhado/decimal-exato.ts";
import type {
  RecebimentoSaidasMateriais,
  SaidaMaterialFinanceira,
} from "../control/saida-material.ts";
@Injectable()
export class SaidaMaterialPrisma implements RecebimentoSaidasMateriais {
  constructor(private readonly prisma: PrismaService) {}
  async receber(e: SaidaMaterialFinanceira) {
    this.prisma.exigirTransacao();
    const db = this.prisma.executor;
    const consumos = [...e.consumos].sort((a, b) => a.loteId.localeCompare(b.loteId));
    const impressao = createHash("sha256")
      .update(JSON.stringify({ ...e, consumos }))
      .digest("hex");
    const existente = await db.$queryRaw<{ impressao: string }[]>`
      SELECT impressao FROM registro_apropriacao_saida WHERE movimentacao_id=${e.movimentacaoId}::uuid`;
    if (existente[0]) {
      if (existente[0].impressao !== impressao) throw new Error("Saída financeira divergente");
      return;
    }
    const movimento = await db.movimentacao.findUniqueOrThrow({ where: { id: e.movimentacaoId } });
    if (
      movimento.tipo !== "Saida" ||
      movimento.obraCodigo !== e.obra ||
      movimento.materialId !== e.materialId ||
      movimento.atividadeId !== e.atividadeId ||
      unidades4(movimento.quantidade.toString()) !== unidades4(e.quantidade) ||
      consumos.length === 0 ||
      new Set(consumos.map((c) => c.loteId)).size !== consumos.length ||
      consumos.reduce((q, c) => q + unidades4(c.quantidade), 0n) !== unidades4(e.quantidade)
    )
      throw new Error("Consumo financeiro incompatível com saída");
    let pendente = 0n;
    for (const c of consumos) {
      if (unidades4(c.quantidade) <= 0n || (c.custoId === null) !== (c.valorCentavos === null))
        throw new Error("Valoração incompleta");
      if (c.custoId === null) {
        pendente += unidades4(c.quantidade);
        continue;
      }
      if (c.valorCentavos === null || !Number.isSafeInteger(c.valorCentavos) || c.valorCentavos < 0)
        throw new Error("Valor de apropriação inválido");
      await db.$executeRaw`INSERT INTO apropriacao_material(movimentacao_id,lote_id,custo_id,obra_codigo,etapa_id,atividade_id,quantidade,valor)
        VALUES(${e.movimentacaoId}::uuid,${c.loteId}::uuid,${c.custoId}::uuid,${e.obra},${e.etapaId}::uuid,${e.atividadeId}::uuid,${c.quantidade}::numeric,${decimalDeCentavos(c.valorCentavos)}::numeric)`;
    }
    // Só a parcela efetivamente desconhecida é pendência; zero conhecido é valor legítimo.
    if (pendente > 0n)
      await db.$executeRaw`INSERT INTO pendencia_valoracao_material(movimentacao_id,obra_codigo,atividade_id,material_id,quantidade,impressao)
      VALUES(${e.movimentacaoId}::uuid,${e.obra},${e.atividadeId}::uuid,${e.materialId}::uuid,${decimal4(pendente)}::numeric,${impressao})`;
    const situacao =
      pendente === 0n
        ? "Apropriada"
        : pendente === unidades4(e.quantidade)
          ? "Pendente de valoração"
          : "Parcialmente apropriada";
    await db.$executeRaw`UPDATE entrega_saida_material SET situacao=${situacao} WHERE movimentacao_id=${e.movimentacaoId}::uuid`;
    await db.$executeRaw`INSERT INTO registro_apropriacao_saida(movimentacao_id,impressao) VALUES(${e.movimentacaoId}::uuid,${impressao})`;
  }
}
