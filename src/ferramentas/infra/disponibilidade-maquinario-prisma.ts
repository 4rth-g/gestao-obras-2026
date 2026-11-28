import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../servidor/prisma.service.ts";
import type { RepositorioDisponibilidadeMaquinario } from "../control/fonte-disponibilidade.ts";
@Injectable()
export class DisponibilidadeMaquinarioPrisma implements RepositorioDisponibilidadeMaquinario {
  constructor(private readonly prisma: PrismaService) {}
  async consultar(obra: string, atividades: readonly string[], sinal: AbortSignal) {
    sinal.throwIfAborted();
    if (!atividades.length) return { itens: [], agenda: [] };
    return this.prisma.cliente.$transaction(
      async (db) => {
        sinal.throwIfAborted();
        await db.$executeRaw`SET TRANSACTION READ ONLY`;
        await db.$executeRaw`SET LOCAL statement_timeout = '1800ms'`;
        const vinculos = await db.agendaItemMaquinario.findMany({
          where: {
            obraCodigo: obra,
            atividadeId: { in: [...atividades] },
            tipo: { in: ["Reserva", "Alocação"] },
            situacao: "Ativa",
            devolvidaEm: null,
          },
          select: { item: { select: { id: true, descricao: true, ativo: true } } },
        });
        const itens = [
          ...new Map(
            vinculos.map((v) => [
              v.item.id,
              { id: v.item.id, nome: v.item.descricao, ativo: v.item.ativo },
            ]),
          ).values(),
        ];
        sinal.throwIfAborted();
        if (!itens.length) return { itens: [], agenda: [] };
        const rows = await db.agendaItemMaquinario.findMany({
          where: { itemId: { in: itens.map((i) => i.id) }, situacao: "Ativa" },
          orderBy: [{ inicio: "asc" }, { id: "asc" }],
          select: {
            id: true,
            itemId: true,
            obraCodigo: true,
            atividadeId: true,
            tipo: true,
            inicio: true,
            fim: true,
            naturezaBloqueio: true,
            retiradaEm: true,
            devolvidaEm: true,
          },
        });
        sinal.throwIfAborted();
        return {
          itens,
          agenda: rows.map((g) => ({
            ...g,
            inicio: g.inicio.toISOString().slice(0, 10),
            fim: g.fim.toISOString().slice(0, 10),
            retiradaEm: g.retiradaEm?.toISOString() ?? null,
            devolvidaEm: g.devolvidaEm?.toISOString() ?? null,
          })),
        };
      },
      { timeout: 2000, maxWait: 2000 },
    );
  }
}
