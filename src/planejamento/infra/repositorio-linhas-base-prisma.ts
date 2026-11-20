import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../servidor/prisma.service.ts";
import type { Prisma } from "../../servidor/prisma/gerado/client.ts";
import type { LinhaBase, NaturezaMarco } from "../entity/tipos.ts";
import { esquemaLinhaBase } from "../entity/esquema-linha-base.ts";
import { RepositorioDependenciasPrisma } from "./repositorio-dependencias-prisma.ts";
import type {
  RepositorioLinhasBase,
  TransacaoLinhasBase,
} from "../control/repositorio-linhas-base.ts";
@Injectable()
export class RepositorioLinhasBasePrisma implements RepositorioLinhasBase {
  constructor(private readonly prisma: PrismaService) {}
  transacionar<T>(f: (tx: TransacaoLinhasBase) => Promise<T>): Promise<T> {
    return this.prisma.transacionar(async () => {
      const b = this.prisma.executor;
      const resumo = (l: {
        id: string;
        numero: number;
        nome: string;
        autorId: string;
        instante: Date;
      }) => ({
        id: l.id,
        numero: l.numero,
        nome: l.nome,
        autorId: l.autorId,
        instante: l.instante.toISOString(),
      });
      return f({
        estado: async (obra) => {
          const grafo = await new RepositorioDependenciasPrisma(this.prisma).transacionar((tx) =>
            tx.plano(obra),
          );
          const etapas = await b.etapa.findMany({
            where: { obraCodigo: obra },
            orderBy: [{ ordem: "asc" }, { id: "asc" }],
          });
          const marcos = await b.marco.findMany({
            where: { obraCodigo: obra },
            orderBy: { id: "asc" },
          });
          const ultimo = await b.linhaBase.findFirst({
            where: { obraCodigo: obra },
            orderBy: { numero: "desc" },
            select: { numero: true },
          });
          return {
            ultimoNumero: ultimo?.numero ?? 0,
            plano: {
              codigoObra: obra,
              ...grafo,
              etapas: etapas.map((e) => ({
                id: e.id,
                versao: e.versao,
                codigo: e.codigo,
                nome: e.nome,
                ...(e.descricao ? { descricao: e.descricao } : {}),
                ordem: e.ordem,
                peso: e.peso.toNumber(),
                inicioPlanejado: e.inicioPlanejado.toISOString().slice(0, 10),
                terminoPlanejado: e.terminoPlanejado.toISOString().slice(0, 10),
              })),
              marcos: marcos.map((m) => ({
                id: m.id,
                versao: m.versao,
                nome: m.nome,
                data: m.data.toISOString().slice(0, 10),
                natureza: m.natureza as NaturezaMarco,
                cancelado: m.cancelado,
                ...(m.descricao ? { descricao: m.descricao } : {}),
                ...(m.etapaId ? { etapaId: m.etapaId } : {}),
                ...(m.atividadeId ? { atividadeId: m.atividadeId } : {}),
              })),
            },
          };
        },
        listar: async (obra) =>
          (
            await b.linhaBase.findMany({
              where: { obraCodigo: obra },
              orderBy: { numero: "desc" },
              omit: { plano: true },
            })
          ).map(resumo),
        consultar: async (obra, id) => {
          const l = await b.linhaBase.findFirst({ where: { obraCodigo: obra, id } });
          return l ? esquemaLinhaBase.parse({ ...resumo(l), plano: l.plano }) : undefined;
        },
        inserir: async (obra, l: LinhaBase, historicoId) => {
          await b.linhaBase.create({
            data: {
              id: l.id,
              obraCodigo: obra,
              numero: l.numero,
              nome: l.nome,
              autorId: l.autorId,
              instante: new Date(l.instante),
              plano: JSON.parse(JSON.stringify(l.plano)) as Prisma.InputJsonValue,
            },
          });
          await b.referenciaEtapa.createMany({
            data: l.plano.etapas.map((e) => ({
              obraCodigo: obra,
              etapaId: e.id,
              origem: "LinhaBase",
              chave: `linha-base:${l.id}`,
            })),
          });
          await b.historicoPlano.create({
            data: {
              id: historicoId,
              obraCodigo: obra,
              autorId: l.autorId,
              instante: new Date(l.instante),
              acao: "Linha de base aprovada",
              dados: { depois: { id: l.id, numero: l.numero, nome: l.nome } },
            },
          });
        },
      });
    });
  }
}
