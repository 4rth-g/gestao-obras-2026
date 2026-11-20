import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../servidor/prisma.service.ts";
import type { Marco as LinhaMarco } from "../../servidor/prisma/gerado/client.ts";
import type { MarcoPersistido } from "../entity/esquema-marco.ts";
import type { NaturezaMarco } from "../entity/tipos.ts";
import type { RepositorioMarcos, TransacaoMarcos } from "../control/repositorio-marcos.ts";
function converter(l: LinhaMarco): MarcoPersistido {
  return {
    id: l.id,
    versao: l.versao,
    nome: l.nome,
    data: l.data.toISOString().slice(0, 10),
    natureza: l.natureza as NaturezaMarco,
    cancelado: l.cancelado,
    ...(l.descricao ? { descricao: l.descricao } : {}),
    ...(l.etapaId ? { etapaId: l.etapaId } : {}),
    ...(l.atividadeId ? { atividadeId: l.atividadeId } : {}),
  };
}
function dados(m: MarcoPersistido) {
  return {
    nome: m.nome,
    data: new Date(`${m.data}T00:00:00Z`),
    natureza: m.natureza,
    descricao: m.descricao ?? null,
    etapaId: m.etapaId ?? null,
    atividadeId: m.atividadeId ?? null,
    cancelado: m.cancelado,
  };
}
@Injectable()
export class RepositorioMarcosPrisma implements RepositorioMarcos {
  constructor(private readonly prisma: PrismaService) {}
  transacionar<T>(f: (tx: TransacaoMarcos) => Promise<T>): Promise<T> {
    return this.prisma.transacionar(async () => {
      const b = this.prisma.executor;
      return f({
        consultar: async (obraCodigo, id) => {
          const l = await b.marco.findFirst({ where: { obraCodigo, id } });
          return l ? converter(l) : undefined;
        },
        listar: async (obraCodigo) =>
          (
            await b.marco.findMany({
              where: { obraCodigo },
              orderBy: [{ data: "asc" }, { nome: "asc" }, { id: "asc" }],
            })
          ).map(converter),
        apoios: async (obraCodigo) => ({
          etapas: await b.etapa.findMany({
            where: { obraCodigo },
            orderBy: [{ ordem: "asc" }, { codigo: "asc" }],
            select: { id: true, codigo: true, nome: true },
          }),
          atividades: await b.atividade.findMany({
            where: { obraCodigo },
            orderBy: { codigo: "asc" },
            select: { id: true, codigo: true, nome: true, cancelada: true },
          }),
        }),
        temEtapa: async (obraCodigo, id) =>
          (await b.etapa.count({ where: { obraCodigo, id } })) > 0,
        temAtividade: async (obraCodigo, id) =>
          (await b.atividade.count({ where: { obraCodigo, id } })) > 0,
        inserir: async (obraCodigo, m) => {
          await b.marco.create({ data: { id: m.id, obraCodigo, versao: m.versao, ...dados(m) } });
        },
        alterar: async (obraCodigo, antes, depois) =>
          (
            await b.marco.updateMany({
              where: { obraCodigo, id: antes.id, versao: antes.versao },
              data: { ...dados(depois), versao: { increment: 1 } },
            })
          ).count === 1,
        sincronizarReferencia: async (obraCodigo, marcoId, etapaId) => {
          const chave = `marco:${marcoId}`;
          // Altera somente a referência deste Marco. LinhaBase e Externa nunca são removidas aqui.
          await b.referenciaEtapa.deleteMany({ where: { obraCodigo, origem: "Marco", chave } });
          if (etapaId)
            await b.referenciaEtapa.create({
              data: { obraCodigo, etapaId, origem: "Marco", chave },
            });
        },
        registrarHistorico: async (r) => {
          await b.historicoPlano.create({
            data: {
              id: r.id,
              obraCodigo: r.obra,
              autorId: r.autorId,
              instante: new Date(r.instante),
              acao: r.acao,
              dados: { ...(r.antes ? { antes: { ...r.antes } } : {}), depois: { ...r.depois } },
            },
          });
        },
      });
    });
  }
}
