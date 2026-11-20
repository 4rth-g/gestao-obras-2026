import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../servidor/prisma.service.ts";
import { RepositorioLinhasBasePrisma } from "./repositorio-linhas-base-prisma.ts";
import { esquemaAtualizacaoProgresso } from "../entity/esquema-execucao.ts";
import type { RepositorioExecucao, TransacaoExecucao } from "../control/repositorio-execucao.ts";
@Injectable()
export class RepositorioExecucaoPrisma implements RepositorioExecucao {
  constructor(private readonly prisma: PrismaService) {}
  transacionar<T>(f: (tx: TransacaoExecucao) => Promise<T>): Promise<T> {
    return this.prisma.transacionar(async () => {
      const b = this.prisma.executor;
      return f({
        plano: async (obra) =>
          (await new RepositorioLinhasBasePrisma(this.prisma).transacionar((tx) => tx.estado(obra)))
            .plano,
        historico: async (obra, id) =>
          (
            await b.atualizacaoProgresso.findMany({
              where: { obraCodigo: obra, atividadeId: id },
              orderBy: { versaoAtividade: "desc" },
            })
          ).map((r) =>
            esquemaAtualizacaoProgresso.parse({
              ...r,
              progressoAnterior: r.progressoAnterior.toNumber(),
              novoProgresso: r.novoProgresso.toNumber(),
              instante: r.instante.toISOString(),
              dataReferencia: r.dataReferencia.toISOString().slice(0, 10),
              chaveOrigem: r.chaveOrigem ?? undefined,
              justificativa: r.justificativa ?? undefined,
              inicioReal: r.inicioReal?.toISOString().slice(0, 10),
              terminoReal: r.terminoReal?.toISOString().slice(0, 10),
              inicioRealAnterior: r.inicioRealAnterior?.toISOString().slice(0, 10),
              terminoRealAnterior: r.terminoRealAnterior?.toISOString().slice(0, 10),
            }),
          ),
        gravar: async (obra, antes, depois, r, historicoId) => {
          const n = await b.atividade.updateMany({
            where: { obraCodigo: obra, id: antes.id, versao: antes.versao },
            data: {
              progresso: depois.progresso,
              inicioReal: depois.inicioReal ? new Date(depois.inicioReal) : null,
              terminoReal: depois.terminoReal ? new Date(depois.terminoReal) : null,
              versao: { increment: 1 },
            },
          });
          if (n.count !== 1) return false;
          await b.atualizacaoProgresso.create({
            data: {
              ...r,
              obraCodigo: obra,
              instante: new Date(r.instante),
              dataReferencia: new Date(r.dataReferencia),
              inicioReal: r.inicioReal ? new Date(r.inicioReal) : null,
              terminoReal: r.terminoReal ? new Date(r.terminoReal) : null,
              inicioRealAnterior: r.inicioRealAnterior ? new Date(r.inicioRealAnterior) : null,
              terminoRealAnterior: r.terminoRealAnterior ? new Date(r.terminoRealAnterior) : null,
            },
          });
          await b.historicoPlano.create({
            data: {
              id: historicoId,
              obraCodigo: obra,
              autorId: r.autorId,
              instante: new Date(r.instante),
              acao: "Progresso atualizado",
              dados: {
                antes: {
                  progresso: antes.progresso,
                  inicioReal: antes.inicioReal ?? null,
                  terminoReal: antes.terminoReal ?? null,
                  versao: antes.versao ?? null,
                },
                depois: { ...r },
              },
            },
          });
          return true;
        },
      });
    });
  }
}
