import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../servidor/prisma.service.ts";
import type {
  NovaReserva,
  RepositorioAgenda,
  ResultadoGravacaoReserva,
} from "../control/repositorio-agenda.ts";

@Injectable()
export class RepositorioAgendaPrisma implements RepositorioAgenda {
  constructor(private readonly prisma: PrismaService) {}

  // Unidade de trabalho compartilhada entre os módulos.
  transacionar<T>(operacao: () => Promise<T>): Promise<T> {
    return this.prisma.transacionar(operacao);
  }

  // UC-FER-02 / RF-FER-03 / RNF-FER-01.
  async criarReserva(dados: NovaReserva): Promise<ResultadoGravacaoReserva> {
    return this.prisma.transacionar<ResultadoGravacaoReserva>(async () => {
      const tx = this.prisma.executor;

      // Serializar operações da agenda para o mesmo item.
      const linhas = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id"
        FROM "item_maquinario"
        WHERE "id" = ${dados.itemId}::uuid
        FOR UPDATE
      `;

      if (linhas.length === 0) {
        return { tipo: "ItemNaoEncontrado" };
      }

      const item = await tx.itemMaquinario.findUnique({
        where: { id: dados.itemId },
        select: { ativo: true },
      });

      if (!item?.ativo) {
        return { tipo: "ItemInativo" };
      }

      // RF-FER-03 — Reservas vigentes e alocações ocupam a agenda.
      const ocupacoes = await tx.agendaItem.count({
        where: {
          itemId: dados.itemId,
          inicio: { lt: dados.fim },
          fim: { gt: dados.inicio },
          OR: [
            {
              tipo: "reserva",
              substituidaEm: null,
            },
            {
              tipo: "alocacao",
            },
          ],
        },
      });

      if (ocupacoes > 0) {
        return { tipo: "Conflito" };
      }

      // RF-FER-08 — Considerar o encerramento antecipado.
      const bloqueios = await tx.bloqueioItem.count({
        where: {
          itemId: dados.itemId,
          inicio: { lt: dados.fim },
          fim: { gt: dados.inicio },
          OR: [{ encerradoEm: null }, { encerradoEm: { gt: dados.inicio } }],
        },
      });

      if (bloqueios > 0) {
        return { tipo: "Conflito" };
      }

      // P2 integrada — Código funcional da agenda.
      const agora = new Date();
      const ano = agora.getUTCFullYear();

      await tx.sequenciaCodigo.createMany({
        data: [
          {
            tipo: "FER-RES",
            ano,
            proximoNumero: 1,
          },
        ],
        skipDuplicates: true,
      });

      const sequencia = await tx.sequenciaCodigo.update({
        where: {
          tipo_ano: { tipo: "FER-RES", ano },
        },
        data: {
          proximoNumero: { increment: 1 },
        },
        select: { proximoNumero: true },
      });

      const numero = sequencia.proximoNumero - 1;
      const codigo = `FER-RES-${ano}-${String(numero).padStart(5, "0")}`;

      const reserva = await tx.agendaItem.create({
        data: {
          codigo,
          itemId: dados.itemId,
          obraCodigo: dados.obraCodigo,
          atividadeId: dados.atividadeId,
          inicio: dados.inicio,
          fim: dados.fim,
          tipo: "reserva",
          autorId: dados.autorId,
          criadaEm: agora,
        },
        select: { id: true },
      });

      // RF-FER-10 — Histórico na mesma transação.
      await tx.historicoItem.create({
        data: {
          itemId: dados.itemId,
          autorId: dados.autorId,
          operacao: "reserva",
          instante: agora,
          dados: {
            agendaId: reserva.id,
            codigo,
            obraCodigo: dados.obraCodigo,
            atividadeId: dados.atividadeId,
            inicio: dados.inicio.toISOString(),
            fim: dados.fim.toISOString(),
          },
        },
      });

      return { tipo: "Criada", id: reserva.id };
    });
  }
}
