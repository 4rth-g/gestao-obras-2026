import { Injectable } from "@nestjs/common";
import { deReais, somar, type Centavos } from "../../compartilhado/dinheiro.ts";
import { PrismaService } from "../../servidor/prisma.service.ts";
import type {
  ComandoCriarVersaoInicial,
  ComandoRegistrarRevisao,
  RepositorioOrcamento,
} from "../control/repositorio-orcamento.ts";
import {
  formatarCodigoBase,
  formatarCodigoVersao,
  type CategoriaCusto,
  type Orcamento,
  type SituacaoOrcamento,
  type VersaoOrcamento,
} from "../entity/esquema-orcamento.ts";

type LinhaPrevisao = {
  id: string;
  categoria: string;
  etapaId: string | null;
  atividadeId: string | null;
  valor: { toString(): string };
};

type LinhaVersao = {
  id: string;
  numero: number;
  situacao: string;
  vigente: boolean;
  justificativa: string | null;
  autorId: string;
  criadaEm: Date;
  previsoes: LinhaPrevisao[];
};

type LinhaOrcamento = {
  id: string;
  obraCodigo: string;
  codigoBase: string;
  versoes: LinhaVersao[];
};

function centavosParaDecimal(valor: Centavos): string {
  return (valor / 100).toFixed(2);
}

function decimalParaCentavos(valor: { toString(): string }): Centavos {
  return deReais(Number(valor.toString()));
}

function mapearVersao(codigoBase: string, linha: LinhaVersao): VersaoOrcamento {
  const previsoes = linha.previsoes.map((p) => ({
    id: p.id,
    categoria: p.categoria as CategoriaCusto,
    etapaId: p.etapaId,
    atividadeId: p.atividadeId,
    valorCentavos: decimalParaCentavos(p.valor),
  }));

  return {
    id: linha.id,
    numero: linha.numero,
    codigoVersao: formatarCodigoVersao(codigoBase, linha.numero),
    situacao: linha.situacao as SituacaoOrcamento,
    vigente: linha.vigente,
    justificativa: linha.justificativa,
    autorId: linha.autorId,
    criadaEm: linha.criadaEm.toISOString(),
    previsoes,
    totalCentavos: somar(...previsoes.map((p) => p.valorCentavos)),
  };
}

function mapearOrcamento(linha: LinhaOrcamento): Orcamento {
  return {
    id: linha.id,
    obraCodigo: linha.obraCodigo,
    codigoBase: linha.codigoBase,
    versoes: linha.versoes.map((v) => mapearVersao(linha.codigoBase, v)),
  };
}

@Injectable()
export class RepositorioOrcamentoPrisma implements RepositorioOrcamento {
  constructor(private readonly prisma: PrismaService) {}

  async obterPorObra(obraCodigo: string): Promise<Orcamento | undefined> {
    const linha = await this.prisma.executor.orcamento.findUnique({
      where: { obraCodigo },
      include: {
        versoes: {
          orderBy: { numero: "asc" },
          include: { previsoes: true },
        },
      },
    });
    return linha ? mapearOrcamento(linha) : undefined;
  }

  async criarComVersaoInicial(comando: ComandoCriarVersaoInicial): Promise<Orcamento> {
    return this.prisma.transacionar(async () => {
      const tx = this.prisma.executor;
      const ano = new Date().getUTCFullYear();
      const seq = await tx.sequenciaOrcamento.upsert({
        where: { ano },
        update: { ultimo: { increment: 1 } },
        create: { ano, ultimo: 1 },
      });
      const codigoBase = formatarCodigoBase(ano, seq.ultimo);

      const criado = await tx.orcamento.create({
        data: {
          obraCodigo: comando.obraCodigo,
          codigoBase,
          versoes: {
            create: {
              numero: 1,
              situacao: "Vigente",
              vigente: true,
              justificativa: comando.justificativa,
              autorId: comando.autorId,
              previsoes: {
                create: comando.previsoes.map((p) => ({
                  obraCodigo: comando.obraCodigo,
                  categoria: p.categoria,
                  etapaId: p.etapaId,
                  atividadeId: p.atividadeId,
                  valor: centavosParaDecimal(p.valorCentavos),
                })),
              },
            },
          },
        },
        include: {
          versoes: {
            orderBy: { numero: "asc" },
            include: { previsoes: true },
          },
        },
      });

      return mapearOrcamento(criado);
    });
  }

  async registrarRevisao(
    comando: ComandoRegistrarRevisao,
  ): Promise<{ orcamento: Orcamento; versao: VersaoOrcamento }> {
    return this.prisma.transacionar(async () => {
      const tx = this.prisma.executor;
      const existente = await tx.orcamento.findUnique({
        where: { obraCodigo: comando.obraCodigo },
        include: {
          versoes: {
            orderBy: { numero: "desc" },
            take: 1,
          },
        },
      });

      if (!existente) {
        throw new Error("Orçamento não encontrado para revisão.");
      }

      const proximoNumero = (existente.versoes[0]?.numero ?? 0) + 1;

      await tx.versaoOrcamento.updateMany({
        where: { orcamentoId: existente.id, vigente: true },
        data: { vigente: false, situacao: "Substituída" },
      });

      const novaVersaoLinha = await tx.versaoOrcamento.create({
        data: {
          orcamentoId: existente.id,
          numero: proximoNumero,
          situacao: "Vigente",
          vigente: true,
          justificativa: comando.justificativa,
          autorId: comando.autorId,
          previsoes: {
            create: comando.previsoes.map((p) => ({
              obraCodigo: comando.obraCodigo,
              categoria: p.categoria,
              etapaId: p.etapaId,
              atividadeId: p.atividadeId,
              valor: centavosParaDecimal(p.valorCentavos),
            })),
          },
        },
        include: { previsoes: true },
      });

      const atualizado = await tx.orcamento.findUniqueOrThrow({
        where: { id: existente.id },
        include: {
          versoes: {
            orderBy: { numero: "asc" },
            include: { previsoes: true },
          },
        },
      });

      return {
        orcamento: mapearOrcamento(atualizado),
        versao: mapearVersao(atualizado.codigoBase, novaVersaoLinha),
      };
    });
  }
}
