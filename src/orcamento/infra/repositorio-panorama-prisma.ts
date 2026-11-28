import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../servidor/prisma.service.ts";
import { distribuirApropriacoes } from "../entity/apropriacao-material.ts";
import { centavosDeDecimal } from "../../compartilhado/decimal-exato.ts";
import type { RepositorioPanoramaFinanceiro } from "../control/consultar-panorama.ts";
@Injectable()
export class RepositorioPanoramaPrisma implements RepositorioPanoramaFinanceiro {
  constructor(private readonly prisma: PrismaService) {}
  transacionar<T>(f: () => Promise<T>) {
    return this.prisma.transacionar(f, 15000);
  }
  async consultar(obraCodigo: string) {
    const db = this.prisma.executor;
    const versao = await db.versaoOrcamento.findFirst({
      where: { orcamento: { obraCodigo }, vigente: true },
      include: { previsoes: true },
    });
    const custos = await db.custo.findMany({
      where: { obraCodigo },
      orderBy: [{ dataFato: "desc" }, { codigo: "asc" }],
    });
    const apropriacoes = await db.$queryRaw<
      { id: string; custoId: string; etapaId: string; atividadeId: string; valor: string }[]
    >`SELECT id::text,custo_id::text AS "custoId",etapa_id::text AS "etapaId",atividade_id::text AS "atividadeId",valor::text
      FROM apropriacao_material WHERE obra_codigo=${obraCodigo} ORDER BY id`;
    const alertas = await db.$queryRaw<
      { ocorrenciaId: string; chaveOrigem: string; estimativaCentavos: bigint; mensagem: string }[]
    >`
      SELECT ocorrencia_id::text AS "ocorrenciaId",chave_origem AS "chaveOrigem",estimativa_centavos AS "estimativaCentavos",mensagem
      FROM alerta_financeiro_controle WHERE obra_codigo=${obraCodigo} ORDER BY criada_em,ocorrencia_id`;
    return {
      alertas: alertas.map((a) => ({ ...a, estimativaCentavos: Number(a.estimativaCentavos) })),
      versao: versao?.numero ?? null,
      previsoes: (versao?.previsoes ?? []).map((p) => ({
        categoria: p.categoria,
        etapaId: p.etapaId,
        atividadeId: p.atividadeId,
        valorCentavos: centavosDeDecimal(p.valor.toString()),
      })),
      custos: distribuirApropriacoes(
        custos.map((c) => ({
          id: c.id,
          codigo: c.codigo,
          categoria: c.categoria,
          etapaId: c.etapaId,
          atividadeId: c.atividadeId,
          situacao: c.situacao,
          origem: c.origem,
          data: c.dataFato.toISOString().slice(0, 10),
          estornadoId: c.estornadoId,
          valorCentavos: centavosDeDecimal(c.valor.toString()),
        })),
        apropriacoes.map(({ valor, ...a }) => ({ ...a, valorCentavos: centavosDeDecimal(valor) })),
      ),
    };
  }
}
