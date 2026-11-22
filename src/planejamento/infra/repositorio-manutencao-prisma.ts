import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../servidor/prisma.service.ts";
import type {
  Etapa as LinhaEtapa,
  Atividade as LinhaAtividade,
} from "../../servidor/prisma/gerado/client.ts";
import type { Etapa, Atividade, Prioridade } from "../entity/tipos.ts";
import { normalizarNomeEtapa } from "../entity/esquema-etapa.ts";
import type {
  RepositorioManutencao,
  TransacaoManutencao,
} from "../control/repositorio-manutencao.ts";
const data = (iso: string) => new Date(`${iso}T00:00:00Z`);
function etapa(l: LinhaEtapa): Etapa {
  return {
    id: l.id,
    codigo: l.codigo,
    versao: l.versao,
    nome: l.nome,
    ...(l.descricao ? { descricao: l.descricao } : {}),
    ordem: l.ordem,
    peso: l.peso.toNumber(),
    inicioPlanejado: l.inicioPlanejado.toISOString().slice(0, 10),
    terminoPlanejado: l.terminoPlanejado.toISOString().slice(0, 10),
  };
}
function atividade(l: LinhaAtividade): Atividade {
  return {
    id: l.id,
    codigo: l.codigo,
    versao: l.versao,
    etapaId: l.etapaId,
    nome: l.nome,
    ...(l.descricao ? { descricao: l.descricao } : {}),
    peso: l.peso.toNumber(),
    prioridade: l.prioridade as Prioridade,
    responsavelId: l.responsavelId,
    inicioPlanejado: l.inicioPlanejado.toISOString().slice(0, 10),
    terminoPlanejado: l.terminoPlanejado.toISOString().slice(0, 10),
    progresso: l.progresso.toNumber(),
    cancelada: l.cancelada,
    ...(l.inicioReal ? { inicioReal: l.inicioReal.toISOString().slice(0, 10) } : {}),
    ...(l.terminoReal ? { terminoReal: l.terminoReal.toISOString().slice(0, 10) } : {}),
    ...(l.motivoCancelamento ? { motivoCancelamento: l.motivoCancelamento } : {}),
  };
}
@Injectable()
export class RepositorioManutencaoPrisma implements RepositorioManutencao {
  constructor(private readonly prisma: PrismaService) {}
  transacionar<T>(operacao: (tx: TransacaoManutencao) => Promise<T>): Promise<T> {
    return this.prisma.transacionar(async () => {
      const b = this.prisma.executor;
      return operacao({
        consultarEtapa: async (obraCodigo, id) => {
          const l = await b.etapa.findFirst({ where: { obraCodigo, id } });
          return l ? etapa(l) : undefined;
        },
        consultarAtividade: async (obraCodigo, id) => {
          const l = await b.atividade.findFirst({ where: { obraCodigo, id } });
          return l ? atividade(l) : undefined;
        },
        atividadesDaEtapa: async (obraCodigo, etapaId) =>
          (await b.atividade.findMany({ where: { obraCodigo, etapaId } })).map(atividade),
        existeNomeEtapa: async (obraCodigo, nomeNormalizado, excetoId) =>
          (await b.etapa.count({ where: { obraCodigo, nomeNormalizado, id: { not: excetoId } } })) >
          0,
        temReferenciaEtapa: async (obraCodigo, id) =>
          (await b.etapa.count({
            where: {
              obraCodigo,
              id,
              OR: [{ referencias: { some: {} } }, { marcos: { some: {} } }],
            },
          })) > 0,
        alterarEtapa: async (obraCodigo, antes, nova) =>
          (
            await b.etapa.updateMany({
              where: { obraCodigo, id: antes.id, versao: antes.versao ?? 1 },
              data: {
                nome: nova.nome,
                nomeNormalizado: normalizarNomeEtapa(nova.nome),
                descricao: nova.descricao || null,
                ordem: nova.ordem,
                peso: nova.peso,
                inicioPlanejado: data(nova.inicioPlanejado),
                terminoPlanejado: data(nova.terminoPlanejado),
                versao: { increment: 1 },
              },
            })
          ).count === 1,
        alterarAtividade: async (obraCodigo, antes, nova) =>
          (
            await b.atividade.updateMany({
              where: { obraCodigo, id: antes.id, versao: antes.versao ?? 1 },
              data: {
                etapaId: nova.etapaId,
                nome: nova.nome,
                descricao: nova.descricao || null,
                peso: nova.peso,
                prioridade: nova.prioridade,
                responsavelId: nova.responsavelId,
                inicioPlanejado: data(nova.inicioPlanejado),
                terminoPlanejado: data(nova.terminoPlanejado),
                cancelada: nova.cancelada,
                motivoCancelamento: nova.motivoCancelamento ?? null,
                versao: { increment: 1 },
              },
            })
          ).count === 1,
        excluirEtapa: async (obraCodigo, antes) =>
          (
            await b.etapa.deleteMany({
              where: { obraCodigo, id: antes.id, versao: antes.versao ?? 1 },
            })
          ).count === 1
            ? "Excluida"
            : "Conflito",
        registrarHistorico: async (r) => {
          await b.historicoPlano.create({
            data: {
              id: r.id,
              obraCodigo: r.obra,
              autorId: r.autorId,
              instante: new Date(r.instante),
              acao: r.acao,
              dados: { antes: { ...r.antes }, ...(r.depois ? { depois: { ...r.depois } } : {}) },
            },
          });
        },
      });
    });
  }
}
