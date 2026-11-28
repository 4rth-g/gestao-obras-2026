import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../servidor/prisma.service.ts";
import type { ReferenciasMateriaisCompras } from "../control/contratos-pedidos.ts";
@Injectable()
export class ReferenciasMateriaisComprasPrisma implements ReferenciasMateriaisCompras {
  constructor(private readonly prisma: PrismaService) {}
  async materialEmPedido(materialId: string) {
    this.prisma.exigirTransacao();
    return (await this.prisma.executor.itemPedido.count({ where: { materialId } })) > 0;
  }
}
