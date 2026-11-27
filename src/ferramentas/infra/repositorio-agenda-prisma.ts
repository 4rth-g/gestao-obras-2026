import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../servidor/prisma.service.ts";
import type {
  NovaReserva,
  RepositorioAgenda,
  ResultadoGravacaoReserva,
  NovaAlocacao,
  RepositorioAlocacao,
  ResultadoGravacaoAlocacao,
} from "../control/repositorio-agenda.ts";

@Injectable()
export class RepositorioAgendaPrisma implements RepositorioAgenda, RepositorioAlocacao {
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

  // UC-FER-03 / RF-FER-04 / RNF-FER-01.
  async criarAlocacao(dados: NovaAlocacao): Promise<ResultadoGravacaoAlocacao> {
    return this.prisma.transacionar<ResultadoGravacaoAlocacao>(async () => {
      const tx = this.prisma.executor;

      // Mesmo protocolo de concorrência utilizado pela reserva.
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
        select: {
          ativo: true,
          origem: true,
          diaria: true,
        },
      });

      if (!item?.ativo) {
        return { tipo: "ItemInativo" };
      }

      // RF-FER-08 — Verificar bloqueios efetivos no intervalo.
      const bloqueios = await tx.bloqueioItem.findMany({
        where: {
          itemId: dados.itemId,
          inicio: { lt: dados.fim },
          fim: { gt: dados.inicio },
        },
        select: {
          inicio: true,
          fim: true,
          encerradoEm: true,
        },
      });

      for (const bloqueio of bloqueios) {
        const fimEfetivo = bloqueio.encerradoEm
          ? new Date(Math.min(bloqueio.fim.getTime(), bloqueio.encerradoEm.getTime()))
          : bloqueio.fim;

        if (fimEfetivo > bloqueio.inicio && fimEfetivo > dados.inicio) {
          return {
            tipo: "Conflito",
            conflito: {
              tipo: "bloqueio",
              inicio: bloqueio.inicio.toISOString(),
              fim: fimEfetivo.toISOString(),
            },
          };
        }
      }

      // RF-FER-04 — Consultar ocupações vigentes.
      const ocupacoes = await tx.agendaItem.findMany({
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
        select: {
          id: true,
          tipo: true,
          obraCodigo: true,
          atividadeId: true,
          inicio: true,
          fim: true,
        },
      });

      // Somente uma reserva equivalente pode ser substituída.
      const reservaSubstituivel = ocupacoes.find(
        (ocupacao) =>
          ocupacao.tipo === "reserva" &&
          ocupacao.obraCodigo === dados.obraCodigo &&
          ocupacao.atividadeId === dados.atividadeId &&
          ocupacao.inicio.getTime() === dados.inicio.getTime() &&
          ocupacao.fim.getTime() === dados.fim.getTime(),
      );

      const conflito = ocupacoes.find((ocupacao) => ocupacao.id !== reservaSubstituivel?.id);

      if (conflito) {
        return {
          tipo: "Conflito",
          conflito: {
            tipo: conflito.tipo,
            inicio: conflito.inicio.toISOString(),
            fim: conflito.fim.toISOString(),
          },
        };
      }

      // P2 integrada — Código funcional da alocação.
      const agora = new Date();
      const ano = agora.getUTCFullYear();

      await tx.sequenciaCodigo.createMany({
        data: [
          {
            tipo: "FER-ALO",
            ano,
            proximoNumero: 1,
          },
        ],
        skipDuplicates: true,
      });

      const sequencia = await tx.sequenciaCodigo.update({
        where: {
          tipo_ano: { tipo: "FER-ALO", ano },
        },
        data: {
          proximoNumero: { increment: 1 },
        },
        select: { proximoNumero: true },
      });

      const numero = sequencia.proximoNumero - 1;
      const codigo = `FER-ALO-${ano}-${String(numero).padStart(5, "0")}`;

      // RF-FER-11 — Preservar a diária do item próprio.
      if (item.origem === "proprio" && item.diaria === null) {
        throw new Error("Item próprio sem diária cadastrada.");
      }

      const alocacao = await tx.agendaItem.create({
        data: {
          codigo,
          itemId: dados.itemId,
          obraCodigo: dados.obraCodigo,
          atividadeId: dados.atividadeId,
          inicio: dados.inicio,
          fim: dados.fim,
          tipo: "alocacao",
          autorId: dados.autorId,
          criadaEm: agora,
          diariaSnapshot: item.origem === "proprio" ? item.diaria : null,
        },
        select: { id: true },
      });

      // RF-FER-04 — Substituição atômica da reserva correspondente.
      if (reservaSubstituivel) {
        await tx.agendaItem.update({
          where: { id: reservaSubstituivel.id },
          data: {
            substituidaEm: agora,
            alocacaoSubstitutaId: alocacao.id,
          },
        });

        await tx.historicoItem.create({
          data: {
            itemId: dados.itemId,
            autorId: dados.autorId,
            operacao: "substituicaoReserva",
            instante: agora,
            dados: {
              reservaId: reservaSubstituivel.id,
              alocacaoId: alocacao.id,
            },
          },
        });
      }

      // RF-FER-10 — Registrar a alocação no histórico.
      await tx.historicoItem.create({
        data: {
          itemId: dados.itemId,
          autorId: dados.autorId,
          operacao: "alocacao",
          instante: agora,
          dados: {
            agendaId: alocacao.id,
            codigo,
            obraCodigo: dados.obraCodigo,
            atividadeId: dados.atividadeId,
            inicio: dados.inicio.toISOString(),
            fim: dados.fim.toISOString(),
            reservaSubstituidaId: reservaSubstituivel?.id ?? null,
          },
        },
      });

      return {
        tipo: "Criada",
        id: alocacao.id,
        reservaSubstituidaId: reservaSubstituivel?.id ?? null,
      };
    });
  }
}
