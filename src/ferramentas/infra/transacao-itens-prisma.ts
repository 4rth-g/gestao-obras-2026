import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../servidor/prisma.service.ts";
import type { TransacaoItens } from "../control/consulta-locacao.ts";
@Injectable()
export class TransacaoItensPrisma implements TransacaoItens {
  constructor(private readonly prisma: PrismaService) {}
  executar<T>(f: () => Promise<T>) {
    return this.prisma.transacionar(f, 15000);
  }
}
