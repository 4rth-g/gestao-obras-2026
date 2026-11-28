import { z } from "zod";
import { CATEGORIAS_CUSTO } from "./esquema-orcamento.ts";
export const esquemaFiltroFinanceiro = z
  .object({
    categoria: z.enum(CATEGORIAS_CUSTO).optional(),
    etapaId: z.uuid().optional(),
    atividadeId: z.uuid().optional(),
    origem: z
      .enum(["Compras", "Controle", "Pessoas", "Materiais", "Ferramentas", "Orçamento"])
      .optional(),
    inicio: z.iso.date().optional(),
    fim: z.iso.date().optional(),
  })
  .strict()
  .refine((f) => !f.inicio || !f.fim || f.inicio <= f.fim, "Período inválido");
export type FiltroFinanceiro = z.infer<typeof esquemaFiltroFinanceiro>;
export type LancamentoFinanceiro = {
  id: string;
  codigo: string;
  categoria: string;
  etapaId: string | null;
  atividadeId: string | null;
  valorCentavos: number;
  situacao: string;
  origem: string;
  data: string;
  estornadoId: string | null;
};
export type PrevisaoFinanceira = {
  categoria: string;
  etapaId: string | null;
  atividadeId: string | null;
  valorCentavos: number;
};
export type TotaisFinanceiros = {
  previstoCentavos: number;
  comprometidoCentavos: number;
  realizadoCentavos: number;
  saldoCentavos: number;
  desvio: boolean;
};
export function totalizarFinanceiro(
  previsoes: readonly PrevisaoFinanceira[],
  custos: readonly LancamentoFinanceiro[],
): TotaisFinanceiros {
  const previstoCentavos = previsoes.reduce((n, p) => n + p.valorCentavos, 0);
  const comprometidoCentavos = custos
    .filter((c) => c.situacao === "Comprometido")
    .reduce((n, c) => n + c.valorCentavos, 0);
  const realizadoCentavos = custos
    .filter((c) => c.situacao === "Realizado")
    .reduce((n, c) => n + c.valorCentavos, 0);
  const saldoCentavos = previstoCentavos - comprometidoCentavos - realizadoCentavos;
  if (
    ![previstoCentavos, comprometidoCentavos, realizadoCentavos, saldoCentavos].every(
      Number.isSafeInteger,
    )
  )
    throw new RangeError("Totais excedem o limite monetário");
  return {
    previstoCentavos,
    comprometidoCentavos,
    realizadoCentavos,
    saldoCentavos,
    desvio: saldoCentavos < 0,
  };
}
export function agruparFinanceiro(
  previsoes: readonly PrevisaoFinanceira[],
  custos: readonly LancamentoFinanceiro[],
) {
  const categorias = [...new Set([...previsoes, ...custos].map((p) => p.categoria))].sort();
  const etapas = [
    ...new Set(
      [...previsoes, ...custos].map((p) => p.etapaId).filter((id): id is string => Boolean(id)),
    ),
  ].sort();
  const atividades = [
    ...new Set(
      [...previsoes, ...custos].map((p) => p.atividadeId).filter((id): id is string => Boolean(id)),
    ),
  ].sort();
  return {
    categorias: categorias.map((categoria) => ({
      categoria,
      ...totalizarFinanceiro(
        previsoes.filter((p) => p.categoria === categoria),
        custos.filter((p) => p.categoria === categoria),
      ),
    })),
    etapas: etapas.map((etapaId) => ({
      etapaId,
      ...totalizarFinanceiro(
        previsoes.filter((p) => p.etapaId === etapaId),
        custos.filter((p) => p.etapaId === etapaId),
      ),
    })),
    atividades: atividades.map((atividadeId) => ({
      atividadeId,
      ...totalizarFinanceiro(
        previsoes.filter((p) => p.atividadeId === atividadeId),
        custos.filter((p) => p.atividadeId === atividadeId),
      ),
    })),
  };
}
