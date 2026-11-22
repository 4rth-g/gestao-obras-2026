import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../servidor/prisma.service.ts";
import type {
  RepositorioDependencias,
  TransacaoDependencias,
} from "../control/repositorio-dependencias.ts";
import type { Prioridade } from "../entity/tipos.ts";
import type { TipoDependencia } from "../entity/tipos.ts";
@Injectable()
export class RepositorioDependenciasPrisma implements RepositorioDependencias {
  constructor(private readonly prisma: PrismaService) {}
  transacionar<T>(f: (tx: TransacaoDependencias) => Promise<T>): Promise<T> {
    return this.prisma.transacionar(async () => {
      const b = this.prisma.executor;
      return f({
        plano: async (obraCodigo) => {
          // Escritores usam FOR UPDATE na mesma Obra. Leituras compartilhadas ficam consistentes.
          await b.$queryRaw`SELECT codigo FROM obra WHERE codigo=${obraCodigo} FOR SHARE`;
          const atividades = await b.atividade.findMany({
            where: { obraCodigo },
            orderBy: { codigo: "asc" },
          });
          const relacoes = await b.dependencia.findMany({
            where: { obraCodigo },
            orderBy: { id: "asc" },
          });
          return {
            atividades: atividades.map((a) => ({
              id: a.id,
              versao: a.versao,
              codigo: a.codigo,
              etapaId: a.etapaId,
              nome: a.nome,
              ...(a.descricao ? { descricao: a.descricao } : {}),
              inicioPlanejado: a.inicioPlanejado.toISOString().slice(0, 10),
              terminoPlanejado: a.terminoPlanejado.toISOString().slice(0, 10),
              peso: a.peso.toNumber(),
              prioridade: a.prioridade as Prioridade,
              responsavelId: a.responsavelId,
              progresso: a.progresso.toNumber(),
              cancelada: a.cancelada,
              ...(a.inicioReal ? { inicioReal: a.inicioReal.toISOString().slice(0, 10) } : {}),
              ...(a.terminoReal ? { terminoReal: a.terminoReal.toISOString().slice(0, 10) } : {}),
              ...(a.motivoCancelamento ? { motivoCancelamento: a.motivoCancelamento } : {}),
            })),
            dependencias: relacoes.map((d) => ({
              id: d.id,
              versao: d.versao,
              predecessoraId: d.predecessoraId,
              sucessoraId: d.sucessoraId,
              tipo: d.tipo as TipoDependencia,
              defasagem: d.defasagem,
            })),
          };
        },
        inserir: async (obraCodigo, d) => {
          await b.dependencia.create({ data: { obraCodigo, ...d } });
        },
        alterar: async (obraCodigo, antes, depois) =>
          (
            await b.dependencia.updateMany({
              where: { obraCodigo, id: antes.id, versao: antes.versao },
              data: {
                predecessoraId: depois.predecessoraId,
                sucessoraId: depois.sucessoraId,
                tipo: depois.tipo,
                defasagem: depois.defasagem,
                versao: { increment: 1 },
              },
            })
          ).count === 1,
        excluir: async (obraCodigo, antes) =>
          (
            await b.dependencia.deleteMany({
              where: { obraCodigo, id: antes.id, versao: antes.versao },
            })
          ).count === 1,
        registrarHistorico: async (r) => {
          await b.historicoPlano.create({
            data: {
              id: r.id,
              obraCodigo: r.obra,
              autorId: r.autorId,
              instante: new Date(r.instante),
              acao: r.acao,
              dados: {
                ...(r.antes ? { antes: { ...r.antes } } : {}),
                ...(r.depois ? { depois: { ...r.depois } } : {}),
              },
            },
          });
        },
      });
    });
  }
}
