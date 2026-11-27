import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../servidor/prisma.service.ts";
import type {
  ConsumidorSaidaOrcamento,
  EventoSaidaMaterialOrcamento,
  PendenciaApropriacaoSaida,
  PublicadorSaidaOrcamento,
  ResultadoReprocessamentoOrcamento,
  SituacaoPendenciaOrcamento,
} from "../control/integracao-orcamento.ts";
import { normalizarQuantidade } from "../entity/esquema-movimentacao.ts";

@Injectable()
export class PublicadorSaidaOrcamentoLocal implements PublicadorSaidaOrcamento {
  constructor(private readonly prisma: PrismaService) {}

  async publicarSaida(evento: EventoSaidaMaterialOrcamento): Promise<void> {
    this.prisma.exigirTransacao();
    const quantidade = normalizarQuantidade(evento.quantidade);
    const registradaEm = new Date(evento.registradaEm);

    await this.prisma.executor.pendenciaApropriacaoOrcamento.upsert({
      where: { movimentacaoId: evento.movimentacaoId },
      create: {
        movimentacaoId: evento.movimentacaoId,
        obraCodigo: evento.obraCodigo,
        materialId: evento.materialId,
        atividadeId: evento.atividadeId,
        quantidade,
        situacao: "Pendente",
        registradaEm,
      },
      update: {},
    });
  }

  async listarPendencias(obraCodigo: string): Promise<readonly PendenciaApropriacaoSaida[]> {
    const registros = await this.prisma.executor.pendenciaApropriacaoOrcamento.findMany({
      where: { obraCodigo },
      orderBy: { registradaEm: "asc" },
    });

    return registros.map((p) => ({
      id: p.id,
      movimentacaoId: p.movimentacaoId,
      obraCodigo: p.obraCodigo,
      materialId: p.materialId,
      atividadeId: p.atividadeId,
      quantidade: Number(p.quantidade),
      situacao: p.situacao as SituacaoPendenciaOrcamento,
      tentativas: p.tentativas,
      ultimoErro: p.ultimoErro,
      registradaEm: p.registradaEm.toISOString(),
      processadaEm: p.processadaEm ? p.processadaEm.toISOString() : null,
    }));
  }

  async reprocessarPendencias(
    obraCodigo: string,
    consumidor: ConsumidorSaidaOrcamento,
  ): Promise<ResultadoReprocessamentoOrcamento> {
    const pendentes = await this.prisma.cliente.pendenciaApropriacaoOrcamento.findMany({
      where: {
        obraCodigo,
        situacao: { in: ["Pendente", "Falha"] },
      },
      orderBy: { registradaEm: "asc" },
    });

    let processadas = 0;
    let falhas = 0;

    for (const item of pendentes) {
      // Reserva atômica para evitar consumo duplicado por workers concorrentes
      const reservada = await this.prisma.cliente.pendenciaApropriacaoOrcamento.updateMany({
        where: {
          id: item.id,
          situacao: { in: ["Pendente", "Falha"] },
        },
        data: {
          tentativas: { increment: 1 },
        },
      });

      if (reservada.count === 0) continue;

      try {
        await consumidor({
          movimentacaoId: item.movimentacaoId,
          obraCodigo: item.obraCodigo,
          materialId: item.materialId,
          quantidade: Number(item.quantidade),
          atividadeId: item.atividadeId,
          registradaEm: item.registradaEm.toISOString(),
        });

        await this.prisma.cliente.pendenciaApropriacaoOrcamento.update({
          where: { id: item.id },
          data: {
            situacao: "Processada",
            ultimoErro: null,
            processadaEm: new Date(),
          },
        });
        processadas += 1;
      } catch (erro) {
        const mensagem =
          erro instanceof Error ? erro.message.slice(0, 500) : "Falha ao processar apropriação.";
        await this.prisma.cliente.pendenciaApropriacaoOrcamento.update({
          where: { id: item.id },
          data: {
            situacao: "Falha",
            ultimoErro: mensagem,
          },
        });
        falhas += 1;
      }
    }

    return {
      totalAvaliadas: pendentes.length,
      processadas,
      falhas,
    };
  }
}
