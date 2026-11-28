import type { LancamentoFinanceiro } from "./panorama-financeiro.ts";
export type ApropriacaoMaterial = {
  id: string;
  custoId: string;
  etapaId: string;
  atividadeId: string;
  valorCentavos: number;
};
/** Visão de distribuição: conserva o custo original, inclusive seus estornos. */
export function distribuirApropriacoes(
  custos: readonly LancamentoFinanceiro[],
  apropriacoes: readonly ApropriacaoMaterial[],
): LancamentoFinanceiro[] {
  const originais = new Map(custos.filter((c) => !c.estornadoId).map((c) => [c.id, c]));
  const parcelas = new Map<
    string,
    { id: string; etapaId: string | null; atividadeId: string | null; valorCentavos: number }[]
  >();
  for (const c of originais.values()) {
    const partes = apropriacoes
      .filter((a) => a.custoId === c.id)
      .sort((a, b) => a.id.localeCompare(b.id));
    if (!partes.length) continue;
    if (c.situacao !== "Realizado" || c.valorCentavos < 0) throw new Error("Custo não apropriável");
    let soma = 0;
    for (const p of partes) {
      if (!Number.isSafeInteger(p.valorCentavos) || p.valorCentavos < 0)
        throw new Error("Apropriação inválida");
      soma += p.valorCentavos;
      if (!Number.isSafeInteger(soma) || soma > c.valorCentavos)
        throw new Error("Apropriações excedem o custo");
    }
    parcelas.set(c.id, [
      ...partes.map((p) => ({
        id: p.id,
        etapaId: p.etapaId,
        atividadeId: p.atividadeId,
        valorCentavos: p.valorCentavos,
      })),
      {
        id: c.id,
        etapaId: c.etapaId,
        atividadeId: c.atividadeId,
        valorCentavos: c.valorCentavos - soma,
      },
    ]);
  }
  const anulados = new Map<string, bigint>();
  return custos.flatMap((c) => {
    const original = c.estornadoId ? originais.get(c.estornadoId) : c;
    const partes = original && parcelas.get(original.id);
    if (!partes || !original) return [c];
    let acumulado = 0n,
      anterior = 0n,
      anteriorAntes = 0n;
    const total = BigInt(original.valorCentavos),
      abs = BigInt(Math.abs(c.valorCentavos));
    const antes = c.estornadoId ? (anulados.get(original.id) ?? 0n) : 0n;
    if (c.estornadoId) {
      if (antes + abs > total) throw new Error("Estornos excedem o custo");
      anulados.set(original.id, antes + abs);
    }
    return partes
      .map((p) => {
        acumulado += BigInt(p.valorCentavos);
        const atual = total === 0n ? 0n : ((antes + abs) * acumulado + total / 2n) / total;
        const atualAntes = total === 0n ? 0n : (antes * acumulado + total / 2n) / total;
        const valorCentavos = c.estornadoId
          ? -Number(atual - anterior - (atualAntes - anteriorAntes))
          : p.valorCentavos;
        anterior = atual;
        anteriorAntes = atualAntes;
        return {
          ...c,
          id: c.estornadoId ? `${c.id}:${p.id}` : p.id,
          etapaId: p.etapaId,
          atividadeId: p.atividadeId,
          valorCentavos,
        };
      })
      .filter((p) => p.valorCentavos !== 0);
  });
}
