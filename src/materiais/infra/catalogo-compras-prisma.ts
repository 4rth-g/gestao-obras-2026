import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../servidor/prisma.service.ts";
import type { CatalogoCompras } from "../control/catalogo-compras.ts";
@Injectable()
export class CatalogoComprasPrisma implements CatalogoCompras {
  constructor(private readonly prisma: PrismaService) {}
  async material(id: string) {
    this.prisma.exigirTransacao();
    await this.prisma.executor.$queryRaw`SELECT id FROM material WHERE id=${id}::uuid FOR SHARE`;
    const m = await this.prisma.executor.material.findUnique({ where: { id } });
    return m ? { id: m.id, unidade: m.unidadeEstoque, ativo: m.situacao === "Ativa" } : undefined;
  }
  async deposito(id: string, obra: string) {
    this.prisma.exigirTransacao();
    await this.prisma.executor.$queryRaw`SELECT id FROM deposito WHERE id=${id}::uuid FOR SHARE`;
    return Boolean(
      await this.prisma.executor.deposito.findFirst({
        where: { id, obraCodigo: obra, ativo: true },
      }),
    );
  }
}
