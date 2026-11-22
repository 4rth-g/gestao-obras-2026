import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../servidor/prisma.service.ts";
import type {
  RepositorioAtividades,
  TransacaoAtividades,
} from "../control/repositorio-atividades.ts";
import type { Prioridade } from "../entity/tipos.ts";
const data = (iso: string) => new Date(`${iso}T00:00:00Z`);
@Injectable()
export class RepositorioAtividadesPrisma implements RepositorioAtividades {
  constructor(private readonly prisma: PrismaService) {}
  transacionar<T>(operacao: (tx: TransacaoAtividades) => Promise<T>): Promise<T> {
    return this.prisma.transacionar(async () => {
      const banco = this.prisma.executor;
      return operacao({
        consultarEtapa: async (obraCodigo, id) => {
          await banco.$queryRaw`SELECT id FROM etapa WHERE obra_codigo = ${obraCodigo} AND id = ${id}::uuid FOR SHARE`;
          const e = await banco.etapa.findFirst({ where: { obraCodigo, id } });
          return e
            ? {
                id: e.id,
                versao: e.versao,
                codigo: e.codigo,
                nome: e.nome,
                ...(e.descricao ? { descricao: e.descricao } : {}),
                ordem: e.ordem,
                peso: e.peso.toNumber(),
                inicioPlanejado: e.inicioPlanejado.toISOString().slice(0, 10),
                terminoPlanejado: e.terminoPlanejado.toISOString().slice(0, 10),
              }
            : undefined;
        },
        proximoSequencial: async (obraCodigo) =>
          (
            await banco.sequenciaAtividade.upsert({
              where: { obraCodigo },
              create: { obraCodigo, ultimo: 1 },
              update: { ultimo: { increment: 1 } },
            })
          ).ultimo,
        inserir: async (obraCodigo, a) => {
          await banco.atividade.create({
            data: {
              ...a,
              obraCodigo,
              inicioPlanejado: data(a.inicioPlanejado),
              terminoPlanejado: data(a.terminoPlanejado),
              inicioReal: a.inicioReal ? data(a.inicioReal) : null,
              terminoReal: a.terminoReal ? data(a.terminoReal) : null,
            },
          });
        },
        registrarHistorico: async (r) => {
          await banco.historicoPlano.create({
            data: {
              id: r.id,
              obraCodigo: r.codigoObra,
              autorId: r.autorId,
              instante: new Date(r.instante),
              acao: "Atividade cadastrada",
              dados: { ...r.atividade },
            },
          });
        },
        listar: async (obraCodigo) =>
          (
            await banco.atividade.findMany({ where: { obraCodigo }, orderBy: { codigo: "asc" } })
          ).map((a) => ({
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
      });
    });
  }
}
