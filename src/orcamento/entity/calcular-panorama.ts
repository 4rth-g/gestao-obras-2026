import { centavos, somar, type Centavos } from "../../compartilhado/dinheiro.ts";
import {
  totalizarCustos,
  type AlertaFinanceiro,
  type Apropriacao,
  type Custo,
  type OrigemCusto,
} from "./esquema-custo.ts";
import { CATEGORIAS_CUSTO, type CategoriaCusto, type Previsao } from "./esquema-orcamento.ts";
import { totalizarPrevisoes } from "./totalizar-orcamento.ts";

export type NivelDesvioFinanceiro = "Obra" | "Categoria" | "Etapa" | "Atividade";

export type LinhaConsolidadaFinanceira = Readonly<{
  previstoCentavos: Centavos;
  comprometidoCentavos: Centavos;
  realizadoCentavos: Centavos;
  saldoCentavos: Centavos;
  emDesvio: boolean;
}>;

export type LinhaCategoriaFinanceira = LinhaConsolidadaFinanceira &
  Readonly<{
    categoria: CategoriaCusto;
  }>;

export type LinhaEapFinanceira = LinhaConsolidadaFinanceira &
  Readonly<{
    id: string;
    codigo: string;
    nome: string;
    etapaId: string | null;
  }>;

export type AlertaDesvioFinanceiro = Readonly<{
  nivel: NivelDesvioFinanceiro;
  referenciaId: string;
  referenciaNome: string;
  previstoCentavos: Centavos;
  comprometidoCentavos: Centavos;
  realizadoCentavos: Centavos;
  excedenteCentavos: Centavos;
}>;

export type FiltrosCalculoPanorama = Readonly<{
  categoria?: CategoriaCusto;
  etapaId?: string;
  atividadeId?: string;
  origem?: OrigemCusto;
  dataInicio?: string;
  dataFim?: string;
}>;

export type ItemEstruturaEap = Readonly<{
  id: string;
  codigo: string;
  nome: string;
  etapaId: string | null;
}>;

export type ResultadoCalculoPanorama = Readonly<{
  totais: LinhaConsolidadaFinanceira;
  porCategoria: readonly LinhaCategoriaFinanceira[];
  porEtapa: readonly LinhaEapFinanceira[];
  porAtividade: readonly LinhaEapFinanceira[];
  alertasDesvio: readonly AlertaDesvioFinanceiro[];
  alertasOcorrencia: readonly AlertaFinanceiro[];
}>;

function montarLinha(
  previstoCentavos: Centavos,
  comprometidoCentavos: Centavos,
  realizadoCentavos: Centavos,
): LinhaConsolidadaFinanceira {
  const totalGasto = somar(comprometidoCentavos, realizadoCentavos);
  const saldoCentavos = centavos(previstoCentavos - totalGasto);
  return {
    previstoCentavos,
    comprometidoCentavos,
    realizadoCentavos,
    saldoCentavos,
    emDesvio: totalGasto > previstoCentavos,
  };
}

function dentroDoPeriodo(dataIso: string, dataInicio?: string, dataFim?: string): boolean {
  if (dataInicio && dataIso < dataInicio) return false;
  if (dataFim && dataIso > dataFim) return false;
  return true;
}

export function calcularPanoramaFinanceiro(entrada: {
  obraCodigo: string;
  obraNome: string;
  previsoes: readonly Previsao[];
  custos: readonly Custo[];
  apropriacoes: readonly Apropriacao[];
  alertas: readonly AlertaFinanceiro[];
  etapas: readonly ItemEstruturaEap[];
  atividades: readonly ItemEstruturaEap[];
  filtros?: FiltrosCalculoPanorama;
}): ResultadoCalculoPanorama {
  const filtros = entrada.filtros ?? {};
  const custosPorId = new Map(entrada.custos.map((c) => [c.id, c]));

  const previsoesFiltradas = entrada.previsoes.filter((item) => {
    if (filtros.categoria && item.categoria !== filtros.categoria) return false;
    if (filtros.etapaId && item.etapaId !== filtros.etapaId) return false;
    if (filtros.atividadeId && item.atividadeId !== filtros.atividadeId) return false;
    return true;
  });

  const custosFiltrados = entrada.custos.filter((item) => {
    if (filtros.categoria && item.categoria !== filtros.categoria) return false;
    if (filtros.etapaId && item.etapaId !== filtros.etapaId) return false;
    if (filtros.atividadeId && item.atividadeId !== filtros.atividadeId) return false;
    if (filtros.origem && item.origem !== filtros.origem) return false;
    if (!dentroDoPeriodo(item.dataFato, filtros.dataInicio, filtros.dataFim)) return false;
    return true;
  });

  const apropriacoesFiltradas = entrada.apropriacoes.filter((apr) => {
    const custoOrigem = custosPorId.get(apr.custoId);
    if (filtros.categoria && custoOrigem?.categoria !== filtros.categoria) return false;
    if (filtros.etapaId && apr.etapaId !== filtros.etapaId) return false;
    if (filtros.atividadeId && apr.atividadeId !== filtros.atividadeId) return false;
    if (filtros.origem && apr.origem !== filtros.origem && custoOrigem?.origem !== filtros.origem) {
      return false;
    }
    const dataRef = custoOrigem?.dataFato ?? apr.criadoEm.slice(0, 10);
    if (!dentroDoPeriodo(dataRef, filtros.dataInicio, filtros.dataFim)) return false;
    return true;
  });

  const alertasOcorrencia = entrada.alertas.filter((alerta) => {
    if (filtros.etapaId && alerta.etapaId !== filtros.etapaId) return false;
    if (filtros.atividadeId && alerta.atividadeId !== filtros.atividadeId) return false;
    if (filtros.origem && alerta.origem !== filtros.origem) return false;
    const dataRef = alerta.criadoEm.slice(0, 10);
    if (!dentroDoPeriodo(dataRef, filtros.dataInicio, filtros.dataFim)) return false;
    return true;
  });

  const totaisPrevistos = totalizarPrevisoes(previsoesFiltradas);
  const totaisCustos = totalizarCustos(custosFiltrados, apropriacoesFiltradas);

  const totais = montarLinha(
    totaisPrevistos.totalObra,
    totaisCustos.comprometidoObra,
    totaisCustos.realizadoObra,
  );

  const categoriasVisiveis = filtros.categoria ? [filtros.categoria] : CATEGORIAS_CUSTO;
  const porCategoria: LinhaCategoriaFinanceira[] = categoriasVisiveis.map((categoria) => ({
    categoria,
    ...montarLinha(
      totaisPrevistos.porCategoria[categoria] ?? centavos(0),
      totaisCustos.porCategoriaComprometido[categoria] ?? centavos(0),
      totaisCustos.porCategoriaRealizado[categoria] ?? centavos(0),
    ),
  }));

  const idsEtapas = new Set<string>([
    ...entrada.etapas.map((e) => e.id),
    ...Object.keys(totaisPrevistos.porEtapa),
    ...Object.keys(totaisCustos.porEtapaComprometido),
    ...Object.keys(totaisCustos.porEtapaRealizado),
  ]);
  const mapaEtapas = new Map(entrada.etapas.map((e) => [e.id, e]));
  const porEtapa: LinhaEapFinanceira[] = Array.from(idsEtapas)
    .filter((id) => !filtros.etapaId || id === filtros.etapaId)
    .map((id) => {
      const info = mapaEtapas.get(id);
      return {
        id,
        codigo: info?.codigo ?? id,
        nome: info?.nome ?? `Etapa ${id}`,
        etapaId: null,
        ...montarLinha(
          totaisPrevistos.porEtapa[id] ?? centavos(0),
          totaisCustos.porEtapaComprometido[id] ?? centavos(0),
          totaisCustos.porEtapaRealizado[id] ?? centavos(0),
        ),
      };
    });

  const idsAtividades = new Set<string>([
    ...entrada.atividades.map((a) => a.id),
    ...Object.keys(totaisPrevistos.porAtividade),
    ...Object.keys(totaisCustos.porAtividadeComprometido),
    ...Object.keys(totaisCustos.porAtividadeRealizado),
  ]);
  const mapaAtividades = new Map(entrada.atividades.map((a) => [a.id, a]));
  const porAtividade: LinhaEapFinanceira[] = Array.from(idsAtividades)
    .filter((id) => {
      if (filtros.atividadeId && id !== filtros.atividadeId) return false;
      if (filtros.etapaId) {
        const info = mapaAtividades.get(id);
        if (info?.etapaId && info.etapaId !== filtros.etapaId) return false;
      }
      return true;
    })
    .map((id) => {
      const info = mapaAtividades.get(id);
      return {
        id,
        codigo: info?.codigo ?? id,
        nome: info?.nome ?? `Atividade ${id}`,
        etapaId: info?.etapaId ?? null,
        ...montarLinha(
          totaisPrevistos.porAtividade[id] ?? centavos(0),
          totaisCustos.porAtividadeComprometido[id] ?? centavos(0),
          totaisCustos.porAtividadeRealizado[id] ?? centavos(0),
        ),
      };
    });

  const alertasDesvio: AlertaDesvioFinanceiro[] = [];
  if (totais.emDesvio) {
    alertasDesvio.push({
      nivel: "Obra",
      referenciaId: entrada.obraCodigo,
      referenciaNome: entrada.obraNome,
      previstoCentavos: totais.previstoCentavos,
      comprometidoCentavos: totais.comprometidoCentavos,
      realizadoCentavos: totais.realizadoCentavos,
      excedenteCentavos: centavos(Math.abs(totais.saldoCentavos)),
    });
  }
  for (const item of porCategoria) {
    if (item.emDesvio) {
      alertasDesvio.push({
        nivel: "Categoria",
        referenciaId: item.categoria,
        referenciaNome: item.categoria,
        previstoCentavos: item.previstoCentavos,
        comprometidoCentavos: item.comprometidoCentavos,
        realizadoCentavos: item.realizadoCentavos,
        excedenteCentavos: centavos(Math.abs(item.saldoCentavos)),
      });
    }
  }
  for (const item of porEtapa) {
    if (item.emDesvio) {
      alertasDesvio.push({
        nivel: "Etapa",
        referenciaId: item.id,
        referenciaNome: `${item.codigo} — ${item.nome}`,
        previstoCentavos: item.previstoCentavos,
        comprometidoCentavos: item.comprometidoCentavos,
        realizadoCentavos: item.realizadoCentavos,
        excedenteCentavos: centavos(Math.abs(item.saldoCentavos)),
      });
    }
  }
  for (const item of porAtividade) {
    if (item.emDesvio) {
      alertasDesvio.push({
        nivel: "Atividade",
        referenciaId: item.id,
        referenciaNome: `${item.codigo} — ${item.nome}`,
        previstoCentavos: item.previstoCentavos,
        comprometidoCentavos: item.comprometidoCentavos,
        realizadoCentavos: item.realizadoCentavos,
        excedenteCentavos: centavos(Math.abs(item.saldoCentavos)),
      });
    }
  }

  return {
    totais,
    porCategoria,
    porEtapa,
    porAtividade,
    alertasDesvio,
    alertasOcorrencia,
  };
}
