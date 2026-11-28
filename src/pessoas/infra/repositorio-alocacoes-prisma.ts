import { Injectable } from "@nestjs/common";
import { randomUUID, createHash } from "node:crypto";
import { PrismaService } from "../../servidor/prisma.service.ts";
import { RepositorioPessoasPrisma } from "./repositorio-pessoas-prisma.ts";
import type { RepositorioAlocacoes } from "../control/alocar-pessoas.ts";
import type { DadosAlocacao, Alocacao } from "../entity/alocacao.ts";
@Injectable()
export class RepositorioAlocacoesPrisma implements RepositorioAlocacoes {
  constructor(
    private readonly prisma: PrismaService,
    private readonly pessoas: RepositorioPessoasPrisma,
  ) {}
  transacionar<T>(f: () => Promise<T>) {
    return this.prisma.transacionar(f);
  }
  async bloquearCatalogo() {
    await this.prisma.executor.$executeRaw`SELECT pg_advisory_xact_lock(734901)`;
  }
  catalogo() {
    return this.pessoas.listar();
  }
  imprimir(v: string) {
    return createHash("sha256").update(v).digest("hex");
  }
  async agenda(): Promise<Alocacao[]> {
    const linhas = await this.prisma.executor.alocacaoPessoa.findMany({
      orderBy: [{ inicio: "asc" }, { id: "asc" }],
      include: { atividade: { select: { codigo: true, nome: true } } },
    });
    return linhas.map((a) => ({
      id: a.id,
      codigo: a.codigo,
      obra: a.obraCodigo,
      atividadeId: a.atividadeId,
      atividade: `${a.atividade.codigo} ${a.atividade.nome} (${a.obraCodigo})`,
      pessoaId: a.pessoaId,
      equipeId: a.equipeId,
      inicio: a.inicio.toISOString().slice(0, 10),
      fim: a.fim.toISOString().slice(0, 10),
      chaveComando: a.chaveComando,
      impressao: a.impressao,
    }));
  }
  async inserir(
    obra: string,
    autor: string,
    d: DadosAlocacao,
    pessoas: readonly { id: string; diariaCentavos: number }[],
    impressao: string,
  ) {
    const ids: string[] = [];
    for (const p of pessoas) {
      const id = randomUUID();
      await this.prisma.executor.alocacaoPessoa.create({
        data: {
          id,
          codigo: `PES-ALO-${id}`,
          obraCodigo: obra,
          atividadeId: d.atividadeId,
          pessoaId: p.id,
          equipeId: d.equipeId ?? null,
          loteEquipe: d.equipeId ? d.chaveComando : null,
          inicio: new Date(`${d.inicio}T00:00:00Z`),
          fim: new Date(`${d.fim}T00:00:00Z`),
          diariaSnapshot: `${Math.floor(p.diariaCentavos / 100)}.${String(p.diariaCentavos % 100).padStart(2, "0")}`,
          chaveComando: d.chaveComando,
          impressao,
          autorId: autor,
        },
      });
      ids.push(id);
    }
    return ids;
  }
}
