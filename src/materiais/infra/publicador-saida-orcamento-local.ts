import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../servidor/prisma.service.ts";
import type {
  EventoSaidaMaterialOrcamento,
  PublicadorSaidaOrcamento,
} from "../control/integracao-orcamento.ts";

@Injectable()
export class PublicadorSaidaOrcamentoLocal implements PublicadorSaidaOrcamento {
  private readonly eventos: EventoSaidaMaterialOrcamento[] = [];

  constructor(private readonly prisma: PrismaService) {}

  async publicarSaida(evento: EventoSaidaMaterialOrcamento): Promise<void> {
    this.prisma.exigirTransacao();
    this.eventos.push(evento);
  }
}
