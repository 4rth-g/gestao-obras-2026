import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../servidor/prisma.service.ts";
import type { RepositorioHistorico, TransacaoHistorico } from "../control/repositorio-historico.ts";
@Injectable()
export class RepositorioHistoricoPrisma implements RepositorioHistorico {
  constructor(private readonly prisma: PrismaService) {}
  transacionar<T>(f: (tx: TransacaoHistorico) => Promise<T>): Promise<T> {
    return this.prisma.transacionar(async () => {
      const b = this.prisma.executor;
      return f({
        listar: async (obra, antesDe, tamanho) => {
          if (
            antesDe &&
            !(await b.historicoPlano.findFirst({
              where: { id: antesDe, obraCodigo: obra },
              select: { id: true },
            }))
          )
            return undefined;
          type Linha = {
            id: string;
            autorId: string;
            instante: Date;
            acao: string;
            dados: unknown;
          };
          // Compara o instante no próprio PostgreSQL: Date em JS perderia os microssegundos do cursor.
          const linhas = antesDe
            ? await b.$queryRaw<
                Linha[]
              >`SELECT h.id,h.autor_id AS "autorId",h.instante,h.acao,h.dados FROM historico_plano h WHERE h.obra_codigo=${obra} AND (h.instante,h.id)<(SELECT limite.instante,limite.id FROM historico_plano limite WHERE limite.obra_codigo=${obra} AND limite.id=${antesDe}::uuid) ORDER BY h.instante DESC,h.id DESC LIMIT ${tamanho + 1}`
            : await b.historicoPlano.findMany({
                where: { obraCodigo: obra },
                orderBy: [{ instante: "desc" }, { id: "desc" }],
                take: tamanho + 1,
                select: { id: true, autorId: true, instante: true, acao: true, dados: true },
              });
          return linhas.map((l) => ({ ...l, instante: l.instante.toISOString() }));
        },
      });
    });
  }
}
