import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../servidor/prisma.service.ts";
import type { RegistroReferenciasEtapa, ReferenciaEtapa } from "../control/referencias-etapa.ts";
/** Contrato interno: módulos chamadores devem autorizar a operação antes de registrar o vínculo. */
@Injectable()
export class ReferenciasEtapaPrisma implements RegistroReferenciasEtapa {
  constructor(private readonly prisma: PrismaService) {}
  async registrar(r: ReferenciaEtapa): Promise<void> {
    if (!r.chave.trim()) throw new Error("Chave da referência obrigatória.");
    await this.prisma.transacionar(async () => {
      const b = this.prisma.executor;
      // Mesmo protocolo de bloqueio da manutenção: referência e exclusão não passam uma pela outra.
      await b.$queryRaw`SELECT codigo FROM obra WHERE codigo = ${r.obra} FOR SHARE`;
      const chave = { obraCodigo: r.obra, etapaId: r.etapaId, origem: r.origem, chave: r.chave };
      await b.referenciaEtapa.upsert({
        where: { obraCodigo_etapaId_origem_chave: chave },
        create: chave,
        update: {},
      });
    });
  }
}
