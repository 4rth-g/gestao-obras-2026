import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../servidor/prisma.service.ts";
import { RepositorioExecucaoPrisma } from "./repositorio-execucao-prisma.ts";
import type {
  RepositorioIntegracao,
  TransacaoIntegracao,
} from "../control/contratos-integracao.ts";
import {
  esquemaConfirmacaoEvento,
  esquemaImpedimentoControle,
} from "../entity/esquema-integracao.ts";
@Injectable()
export class RepositorioIntegracaoPrisma implements RepositorioIntegracao {
  constructor(private readonly prisma: PrismaService) {}
  transacionar<T>(f: (tx: TransacaoIntegracao) => Promise<T>): Promise<T> {
    return this.prisma.transacionar(async () => {
      const b = this.prisma.executor;
      return new RepositorioExecucaoPrisma(this.prisma).transacionar((tx) =>
        f({
          plano: tx.plano,
          gravarProgresso: tx.gravar,
          recebido: async (tipo, chave) => {
            const e = await b.eventoControlePlanejamento.findUnique({
              where: { tipo_chaveOrigem: { tipo, chaveOrigem: chave } },
            });
            return e
              ? { impressao: e.impressao, resultado: esquemaConfirmacaoEvento.parse(e.resultado) }
              : undefined;
          },
          guardar: async (e, impressao, resultado, id) => {
            await b.eventoControlePlanejamento.create({
              data: {
                id,
                tipo: e.tipo,
                chaveOrigem: e.chaveOrigem,
                obraCodigo: e.obra,
                impressao,
                resultado: { ...resultado },
              },
            });
          },
          gravarImpedimento: async (i, historicoId) => {
            await b.impedimentoControle.create({
              data: {
                id: i.id,
                obraCodigo: i.obra,
                atividadeId: i.atividadeId ?? null,
                etapaId: i.etapaId ?? null,
                tipo: i.tipo,
                chaveOrigem: i.chaveOrigem,
                descricao: i.descricao,
                inicio: new Date(i.inicio),
                termino: new Date(i.termino),
                autorId: i.autorId,
                instante: new Date(i.instante),
              },
            });
            await b.historicoPlano.create({
              data: {
                id: historicoId,
                obraCodigo: i.obra,
                autorId: i.autorId,
                instante: new Date(i.instante),
                acao: "Impedimento recebido de Controle",
                dados: { depois: { ...i } },
              },
            });
          },
          listarImpedimentos: async (obra) =>
            (
              await b.impedimentoControle.findMany({
                where: { obraCodigo: obra },
                orderBy: [{ instante: "desc" }, { id: "asc" }],
              })
            ).map((i) => {
              const { obraCodigo, ...campos } = i;
              return esquemaImpedimentoControle.parse({
                ...campos,
                atividadeId: i.atividadeId ?? undefined,
                etapaId: i.etapaId ?? undefined,
                obra: obraCodigo,
                inicio: i.inicio.toISOString().slice(0, 10),
                termino: i.termino.toISOString().slice(0, 10),
                instante: i.instante.toISOString(),
                origem: "Controle Operacional da Obra",
              });
            }),
        }),
      );
    });
  }
}
