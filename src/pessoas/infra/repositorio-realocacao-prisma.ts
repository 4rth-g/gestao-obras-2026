import { Injectable } from "@nestjs/common";
import { createHash } from "node:crypto";
import { PrismaService } from "../../servidor/prisma.service.ts";
import type { RepositorioRealocacao } from "../control/manter-realocacao.ts";
import type { OcorrenciaMaoDeObra, SolicitacaoRealocacao } from "../entity/realocacao.ts";
type Linha = {
  id: string;
  obraCodigo: string;
  atividadeId: string;
  ocorrenciaId: string;
  chaveOrigem: string;
  motivo: string;
  impressao: string;
  recebidaEm: Date;
  situacao: string;
  atendidaPor: string | null;
  atendidaEm: Date | null;
};
function converter(a: Linha): SolicitacaoRealocacao {
  if (a.situacao !== "Pendente" && a.situacao !== "Atendida") throw new Error("Situação inválida");
  return {
    id: a.id,
    obra: a.obraCodigo,
    atividadeId: a.atividadeId,
    ocorrenciaId: a.ocorrenciaId,
    chaveOrigem: a.chaveOrigem,
    motivo: a.motivo,
    impressao: a.impressao,
    recebidaEm: a.recebidaEm.toISOString(),
    situacao: a.situacao,
    atendidaPor: a.atendidaPor,
    atendidaEm: a.atendidaEm?.toISOString() ?? null,
  };
}
@Injectable()
export class RepositorioRealocacaoPrisma implements RepositorioRealocacao {
  constructor(private readonly prisma: PrismaService) {}
  exigirTransacao() {
    this.prisma.exigirTransacao();
  }
  transacionar<T>(f: () => Promise<T>) {
    return this.prisma.transacionar(f);
  }
  imprimir(v: string) {
    return createHash("sha256").update(v).digest("hex");
  }
  async listar(obraCodigo: string) {
    return (
      await this.prisma.executor.solicitacaoRealocacao.findMany({
        where: { obraCodigo },
        orderBy: [{ recebidaEm: "desc" }, { id: "desc" }],
      })
    ).map(converter);
  }
  async buscarOrigem(chaveOrigem: string, ocorrenciaId: string) {
    return (
      await this.prisma.executor.solicitacaoRealocacao.findMany({
        where: { OR: [{ chaveOrigem }, { ocorrenciaId }] },
      })
    ).map(converter);
  }
  async inserir(e: OcorrenciaMaoDeObra, impressao: string) {
    return (
      await this.prisma.executor.solicitacaoRealocacao.create({
        data: {
          obraCodigo: e.obra,
          atividadeId: e.atividadeId,
          ocorrenciaId: e.ocorrenciaId,
          chaveOrigem: e.chaveOrigem,
          motivo: e.motivo,
          impressao,
        },
      })
    ).id;
  }
  async atender(id: string, obraCodigo: string, atendidaPor: string) {
    await this.prisma.executor.solicitacaoRealocacao.updateMany({
      where: { id, obraCodigo, situacao: "Pendente" },
      data: { situacao: "Atendida", atendidaPor, atendidaEm: new Date() },
    });
    const a = await this.prisma.executor.solicitacaoRealocacao.findFirstOrThrow({
      where: { id, obraCodigo },
    });
    return converter(a);
  }
}
