import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../servidor/prisma.service.ts";
import type { ConsultaTransportadores } from "../control/consulta-transportadores.ts";
@Injectable()
export class ConsultaTransportadoresPrisma implements ConsultaTransportadores {
  constructor(private readonly prisma: PrismaService) {}
  async ativo(id: string) {
    this.prisma.exigirTransacao();
    await this.prisma.executor.$queryRaw`SELECT id FROM fornecedor WHERE id=${id}::uuid FOR SHARE`;
    return !!(await this.prisma.executor.fornecedor.findFirst({ where: { id, ativo: true } }));
  }
  listar() {
    return this.prisma.executor.fornecedor.findMany({
      where: { ativo: true },
      select: { id: true, nome: true },
      orderBy: { nome: "asc" },
    });
  }
}
