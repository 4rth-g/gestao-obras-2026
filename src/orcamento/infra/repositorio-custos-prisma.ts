import { Injectable } from "@nestjs/common";
import { centavos } from "../../compartilhado/dinheiro.ts";
import { PrismaService } from "../../servidor/prisma.service.ts";
import type {
  ComandoCriarAlertaFinanceiro,
  ComandoCriarApropriacao,
  ComandoCriarCusto,
  RepositorioCustos,
} from "../control/repositorio-custos.ts";
import {
  formatarCodigoCusto,
  type AlertaFinanceiro,
  type Apropriacao,
  type Custo,
  type OrigemCusto,
  type SituacaoCusto,
} from "../entity/esquema-custo.ts";
import type { CategoriaCusto } from "../entity/esquema-orcamento.ts";

function decimalParaCentavos(valor: { toString(): string }) {
  return centavos(Math.round(Number(valor.toString()) * 100));
}

function centavosParaDecimalTexto(valorCentavos: number): string {
  return (valorCentavos / 100).toFixed(2);
}

function mapearCusto(row: {
  id: string;
  codigo: string;
  obraCodigo: string;
  categoria: string;
  etapaId: string | null;
  atividadeId: string | null;
  dataFato: Date;
  origem: string;
  chave: string;
  situacao: string;
  valor: { toString(): string };
  pedidoReferencia: string | null;
  estornadoId: string | null;
  justificativa: string | null;
  autorId: string;
  criadoEm: Date;
}): Custo {
  return {
    id: row.id,
    codigo: row.codigo,
    obraCodigo: row.obraCodigo,
    categoria: row.categoria as CategoriaCusto,
    etapaId: row.etapaId,
    atividadeId: row.atividadeId,
    dataFato: row.dataFato.toISOString().slice(0, 10),
    origem: row.origem as OrigemCusto,
    chave: row.chave,
    situacao: row.situacao as SituacaoCusto,
    valorCentavos: decimalParaCentavos(row.valor),
    pedidoReferencia: row.pedidoReferencia,
    estornadoId: row.estornadoId,
    justificativa: row.justificativa,
    autorId: row.autorId,
    criadoEm: row.criadoEm.toISOString(),
  };
}

function mapearApropriacao(row: {
  id: string;
  obraCodigo: string;
  custoId: string;
  etapaId: string | null;
  atividadeId: string;
  valor: { toString(): string };
  origem: string;
  chave: string;
  reversaoId: string | null;
  criadoEm: Date;
}): Apropriacao {
  return {
    id: row.id,
    obraCodigo: row.obraCodigo,
    custoId: row.custoId,
    etapaId: row.etapaId,
    atividadeId: row.atividadeId,
    valorCentavos: decimalParaCentavos(row.valor),
    origem: row.origem as OrigemCusto,
    chave: row.chave,
    reversaoId: row.reversaoId,
    criadoEm: row.criadoEm.toISOString(),
  };
}

function mapearAlerta(row: {
  id: string;
  obraCodigo: string;
  etapaId: string | null;
  atividadeId: string | null;
  origem: string;
  chave: string;
  estimativa: { toString(): string };
  mensagem: string;
  criadoEm: Date;
}): AlertaFinanceiro {
  return {
    id: row.id,
    obraCodigo: row.obraCodigo,
    etapaId: row.etapaId,
    atividadeId: row.atividadeId,
    origem: row.origem as OrigemCusto,
    chave: row.chave,
    estimativaCentavos: decimalParaCentavos(row.estimativa),
    mensagem: row.mensagem,
    criadoEm: row.criadoEm.toISOString(),
  };
}

@Injectable()
export class RepositorioCustosPrisma implements RepositorioCustos {
  constructor(private readonly prisma: PrismaService) {}

  async listarPorObra(obraCodigo: string): Promise<readonly Custo[]> {
    const linhas = await this.prisma.executor.custo.findMany({
      where: { obraCodigo },
      orderBy: [{ dataFato: "desc" }, { criadoEm: "desc" }],
    });
    return linhas.map(mapearCusto);
  }

  async obterPorId(obraCodigo: string, custoId: string): Promise<Custo | undefined> {
    const linha = await this.prisma.executor.custo.findFirst({
      where: { id: custoId, obraCodigo },
    });
    return linha ? mapearCusto(linha) : undefined;
  }

  async obterPorOrigemChave(origem: OrigemCusto, chave: string): Promise<Custo | undefined> {
    const linha = await this.prisma.executor.custo.findUnique({
      where: { origem_chave: { origem, chave } },
    });
    return linha ? mapearCusto(linha) : undefined;
  }

  async obterApropriacaoPorOrigemChave(
    origem: OrigemCusto,
    chave: string,
  ): Promise<Apropriacao | undefined> {
    const linha = await this.prisma.executor.apropriacao.findUnique({
      where: { origem_chave: { origem, chave } },
    });
    return linha ? mapearApropriacao(linha) : undefined;
  }

  async obterAlertaPorOrigemChave(
    origem: OrigemCusto,
    chave: string,
  ): Promise<AlertaFinanceiro | undefined> {
    const linha = await this.prisma.executor.alertaFinanceiro.findUnique({
      where: { origem_chave: { origem, chave } },
    });
    return linha ? mapearAlerta(linha) : undefined;
  }

  async listarApropriacoesPorCusto(custoId: string): Promise<readonly Apropriacao[]> {
    const linhas = await this.prisma.executor.apropriacao.findMany({
      where: { custoId },
      orderBy: { criadoEm: "asc" },
    });
    return linhas.map(mapearApropriacao);
  }

  async listarApropriacoesPorObra(obraCodigo: string): Promise<readonly Apropriacao[]> {
    const linhas = await this.prisma.executor.apropriacao.findMany({
      where: { obraCodigo },
      orderBy: { criadoEm: "asc" },
    });
    return linhas.map(mapearApropriacao);
  }

  async listarAlertasPorObra(obraCodigo: string): Promise<readonly AlertaFinanceiro[]> {
    const linhas = await this.prisma.executor.alertaFinanceiro.findMany({
      where: { obraCodigo },
      orderBy: { criadoEm: "desc" },
    });
    return linhas.map(mapearAlerta);
  }

  async criarCusto(comando: ComandoCriarCusto): Promise<Custo> {
    const ano = new Date().getUTCFullYear();
    const seq = await this.prisma.executor.sequenciaCusto.upsert({
      where: { ano },
      create: { ano, ultimo: 1 },
      update: { ultimo: { increment: 1 } },
    });

    const criado = await this.prisma.executor.custo.create({
      data: {
        codigo: formatarCodigoCusto(ano, seq.ultimo),
        obraCodigo: comando.obraCodigo,
        categoria: comando.categoria,
        etapaId: comando.etapaId,
        atividadeId: comando.atividadeId,
        dataFato: new Date(`${comando.dataFato}T00:00:00.000Z`),
        origem: comando.origem,
        chave: comando.chave,
        situacao: comando.situacao,
        valor: centavosParaDecimalTexto(comando.valorCentavos),
        pedidoReferencia: comando.pedidoReferencia,
        estornadoId: comando.estornadoId,
        justificativa: comando.justificativa,
        autorId: comando.autorId,
      },
    });
    return mapearCusto(criado);
  }

  async criarApropriacao(comando: ComandoCriarApropriacao): Promise<Apropriacao> {
    const criada = await this.prisma.executor.apropriacao.create({
      data: {
        obraCodigo: comando.obraCodigo,
        custoId: comando.custoId,
        etapaId: comando.etapaId,
        atividadeId: comando.atividadeId,
        valor: centavosParaDecimalTexto(comando.valorCentavos),
        origem: comando.origem,
        chave: comando.chave,
      },
    });
    return mapearApropriacao(criada);
  }

  async criarAlertaFinanceiro(comando: ComandoCriarAlertaFinanceiro): Promise<AlertaFinanceiro> {
    const criado = await this.prisma.executor.alertaFinanceiro.create({
      data: {
        obraCodigo: comando.obraCodigo,
        etapaId: comando.etapaId,
        atividadeId: comando.atividadeId,
        origem: comando.origem,
        chave: comando.chave,
        estimativa: centavosParaDecimalTexto(comando.estimativaCentavos),
        mensagem: comando.mensagem,
      },
    });
    return mapearAlerta(criado);
  }
}
