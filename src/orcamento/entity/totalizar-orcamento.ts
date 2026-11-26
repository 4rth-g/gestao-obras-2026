import { centavos, somar, type Centavos } from "../../compartilhado/dinheiro.ts";
import { CATEGORIAS_CUSTO, type CategoriaCusto } from "./esquema-orcamento.ts";

export type ItemPrevisaoTotalizavel = {
  readonly categoria: CategoriaCusto;
  readonly etapaId: string | null;
  readonly atividadeId: string | null;
  readonly valorCentavos: Centavos;
};

export type TotaisOrcamento = {
  readonly totalObra: Centavos;
  readonly diretoObra: Centavos;
  readonly porEtapa: Readonly<Record<string, Centavos>>;
  readonly porAtividade: Readonly<Record<string, Centavos>>;
  readonly porCategoria: Readonly<Record<CategoriaCusto, Centavos>>;
};

export function totalizarPrevisoes(previsoes: readonly ItemPrevisaoTotalizavel[]): TotaisOrcamento {
  let totalObra = centavos(0);
  let diretoObra = centavos(0);
  const porEtapa: Record<string, Centavos> = {};
  const porAtividade: Record<string, Centavos> = {};
  const porCategoria = Object.fromEntries(
    CATEGORIAS_CUSTO.map((categoria) => [categoria, centavos(0)]),
  ) as Record<CategoriaCusto, Centavos>;

  for (const item of previsoes) {
    totalObra = somar(totalObra, item.valorCentavos);
    porCategoria[item.categoria] = somar(porCategoria[item.categoria], item.valorCentavos);

    if (item.atividadeId !== null) {
      const atualAtividade = porAtividade[item.atividadeId] ?? centavos(0);
      porAtividade[item.atividadeId] = somar(atualAtividade, item.valorCentavos);
    }

    if (item.etapaId !== null) {
      const atualEtapa = porEtapa[item.etapaId] ?? centavos(0);
      porEtapa[item.etapaId] = somar(atualEtapa, item.valorCentavos);
    } else if (item.atividadeId === null) {
      diretoObra = somar(diretoObra, item.valorCentavos);
    }
  }

  return {
    totalObra,
    diretoObra,
    porEtapa,
    porAtividade,
    porCategoria,
  };
}
