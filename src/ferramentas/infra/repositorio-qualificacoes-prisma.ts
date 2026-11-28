import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../servidor/prisma.service.ts";
import type { RepositorioQualificacoes } from "../control/repositorio-qualificacoes.ts";

// UC-FER-01 / RF-FER-02 — Persistência das qualificações exigidas.
@Injectable()
export class RepositorioQualificacoesPrisma implements RepositorioQualificacoes {
  constructor(private readonly prisma: PrismaService) {}

  async buscarTipoItem(itemId: string) {
    const item = await this.prisma.cliente.itemMaquinario.findUnique({
      where: { id: itemId },
      select: { tipo: true },
    });

    return item?.tipo ?? null;
  }

  async incluir(itemId: string, qualificacaoId: string): Promise<boolean> {
    const resultado = await this.prisma.cliente.qualificacaoExigidaItem.createMany({
      data: [{ itemId, qualificacaoId }],
      skipDuplicates: true,
    });

    return resultado.count > 0;
  }

  async remover(itemId: string, qualificacaoId: string): Promise<boolean> {
    const resultado = await this.prisma.cliente.qualificacaoExigidaItem.deleteMany({
      where: { itemId, qualificacaoId },
    });

    return resultado.count > 0;
  }

  async listar(itemId: string): Promise<string[]> {
    const registros = await this.prisma.cliente.qualificacaoExigidaItem.findMany({
      where: { itemId },
      select: { qualificacaoId: true },
      orderBy: { qualificacaoId: "asc" },
    });

    return registros.map((registro) => registro.qualificacaoId);
  }
}
