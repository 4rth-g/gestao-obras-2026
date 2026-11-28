import { dataDeHoje } from "../../compartilhado/data.ts";
import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../servidor/prisma.service.ts";
import { centavosDeDecimal } from "../../compartilhado/decimal-exato.ts";
import type { RepositorioConclusaoPessoas } from "../control/concluir-alocacao.ts";
@Injectable()
export class RepositorioConclusaoPrisma implements RepositorioConclusaoPessoas {
  constructor(private readonly prisma: PrismaService) {}
  transacionar<T>(f: () => Promise<T>) {
    return this.prisma.transacionar(f, 15000);
  }
  hoje() {
    return dataDeHoje();
  }
  async listar(obraCodigo: string) {
    return (
      await this.prisma.executor.alocacaoPessoa.findMany({
        where: { obraCodigo },
        orderBy: [{ inicio: "asc" }, { id: "asc" }],
      })
    ).map((a) => ({
      id: a.id,
      obra: a.obraCodigo,
      atividadeId: a.atividadeId,
      pessoaId: a.pessoaId,
      inicio: a.inicio.toISOString().slice(0, 10),
      fim: a.fim.toISOString().slice(0, 10),
      diariaCentavos: centavosDeDecimal(a.diariaSnapshot.toString()),
      concluida: !!a.concluidaEm,
    }));
  }
  async concluir(id: string) {
    this.prisma.exigirTransacao();
    const n = await this.prisma.executor.alocacaoPessoa.updateMany({
      where: { id, concluidaEm: null },
      data: { concluidaEm: new Date() },
    });
    if (n.count !== 1) throw new Error("Alocação já concluída");
  }
}
