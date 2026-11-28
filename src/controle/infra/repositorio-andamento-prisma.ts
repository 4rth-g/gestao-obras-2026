import { createHash } from "node:crypto";
import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../servidor/prisma.service.ts";
import type { RepositorioAndamento } from "../control/registrar-andamento.ts";
import type { DadosAndamento } from "../entity/andamento.ts";

@Injectable()
export class RepositorioAndamentoPrisma implements RepositorioAndamento {
  constructor(private readonly prisma: PrismaService) {}
  imprimir(valor: string) {
    return createHash("sha256").update(valor).digest("hex");
  }
  transacionar<T>(f: () => Promise<T>) {
    return this.prisma.transacionar(f);
  }
  async buscar(chaveComando: string) {
    return (
      (await this.prisma.executor.andamentoControle.findUnique({
        where: { chaveComando },
        select: { id: true, impressao: true },
      })) ?? undefined
    );
  }
  async inserir(obraCodigo: string, autorId: string, d: DadosAndamento, impressao: string) {
    const r = await this.prisma.executor.andamentoControle.create({
      data: {
        obraCodigo,
        autorId,
        atividadeId: d.atividadeId,
        chaveComando: d.chaveComando,
        impressao,
        progresso: d.novoProgresso,
        dataReferencia: new Date(`${d.dataReferencia}T00:00:00Z`),
        terminoReal: d.terminoReal ? new Date(`${d.terminoReal}T00:00:00Z`) : null,
        justificativa: d.justificativa || null,
        observacao: d.observacao || null,
      },
      select: { id: true },
    });
    return r.id;
  }
}
