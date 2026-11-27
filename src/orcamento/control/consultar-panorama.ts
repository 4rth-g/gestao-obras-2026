import { centavos, type Centavos } from "../../compartilhado/dinheiro.ts";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import type { ConsultaObrasPlanejamento, SituacaoObra } from "../../obras/api.ts";
import type { ConsultaPlanejamento } from "../../planejamento/api.ts";
import {
  calcularPanoramaFinanceiro,
  type AlertaDesvioFinanceiro,
  type FiltrosCalculoPanorama,
  type ItemEstruturaEap,
  type LinhaCategoriaFinanceira,
  type LinhaConsolidadaFinanceira,
  type LinhaEapFinanceira,
} from "../entity/calcular-panorama.ts";
import type { AlertaFinanceiro } from "../entity/esquema-custo.ts";
import type { VersaoOrcamento } from "../entity/esquema-orcamento.ts";
import {
  podeConsultarPanoramaCompleto,
  podeConsultarPanoramaResumido,
  somenteCliente,
} from "./permissoes-orcamento.ts";
import type { RepositorioCustos } from "./repositorio-custos.ts";
import type { RepositorioOrcamento } from "./repositorio-orcamento.ts";

export type DependenciasPanorama = Readonly<{
  obras: ConsultaObrasPlanejamento;
  orcamentos: RepositorioOrcamento;
  custos: RepositorioCustos;
  planejamento: ConsultaPlanejamento;
}>;

export type FiltrosPanoramaFinanceiro = FiltrosCalculoPanorama;

export type PanoramaFinanceiroCompleto = Readonly<{
  modo: "Completo";
  obraCodigo: string;
  obraNome: string;
  situacaoObra: SituacaoObra;
  codigoVersaoVigente: string | null;
  totais: LinhaConsolidadaFinanceira;
  porCategoria: readonly LinhaCategoriaFinanceira[];
  porEtapa: readonly LinhaEapFinanceira[];
  porAtividade: readonly LinhaEapFinanceira[];
  alertasDesvio: readonly AlertaDesvioFinanceiro[];
  alertasOcorrencia: readonly AlertaFinanceiro[];
}>;

export type PanoramaFinanceiroResumido = Readonly<{
  modo: "Resumido";
  obraCodigo: string;
  obraNome: string;
  situacaoObra: SituacaoObra;
  codigoVersaoVigente: string | null;
  totais: LinhaConsolidadaFinanceira;
}>;

export type ResultadoPanoramaFinanceiro =
  | {
      tipo: "Consultado";
      panorama: PanoramaFinanceiroCompleto | PanoramaFinanceiroResumido;
    }
  | { tipo: "ObraNaoEncontrada" }
  | { tipo: "AcessoNegado"; motivo: string };

export type IndicadorFinanceiroObra = Readonly<{
  previstoCentavos: Centavos;
  comprometidoCentavos: Centavos;
  realizadoCentavos: Centavos;
}>;

export async function consultarPanoramaFinanceiro(
  deps: DependenciasPanorama,
  usuario: UsuarioAutenticado,
  obraCodigo: string,
  filtros?: FiltrosPanoramaFinanceiro,
): Promise<ResultadoPanoramaFinanceiro> {
  const contexto = await deps.obras.consultarContexto(obraCodigo, usuario, false);
  if (!contexto) return { tipo: "ObraNaoEncontrada" };

  if (!podeConsultarPanoramaResumido(contexto)) {
    return {
      tipo: "AcessoNegado",
      motivo: "Seu papel nesta obra não permite consultar o panorama financeiro.",
    };
  }

  const [orcamento, custos, apropriacoes, alertas, resultadoEap] = await Promise.all([
    deps.orcamentos.obterPorObra(obraCodigo),
    deps.custos.listarPorObra(obraCodigo),
    deps.custos.listarApropriacoesPorObra(obraCodigo),
    deps.custos.listarAlertasPorObra(obraCodigo),
    deps.planejamento.consultarReferenciasEap(usuario, obraCodigo).catch(() => null),
  ]);

  const versaoVigente = orcamento?.versoes.find((v: VersaoOrcamento) => v.vigente) ?? null;

  const referenciasEap =
    resultadoEap && resultadoEap.tipo === "ReferenciasDisponibilizadas" ? resultadoEap : null;

  const etapas: ItemEstruturaEap[] = (referenciasEap?.etapas ?? []).map((etapa) => ({
    id: etapa.id,
    codigo: etapa.codigo,
    nome: etapa.nome,
    etapaId: null,
  }));

  const atividades: ItemEstruturaEap[] = (referenciasEap?.atividades ?? []).map((atividade) => ({
    id: atividade.id,
    codigo: atividade.codigo,
    nome: atividade.nome,
    etapaId: atividade.etapaId,
  }));

  const clienteApenas = somenteCliente(contexto) || !podeConsultarPanoramaCompleto(contexto);

  const calculo = calcularPanoramaFinanceiro({
    obraCodigo: contexto.codigo,
    obraNome: contexto.nome,
    previsoes: versaoVigente?.previsoes ?? [],
    custos,
    apropriacoes,
    alertas,
    etapas,
    atividades,
    filtros: clienteApenas ? undefined : filtros,
  });

  if (clienteApenas) {
    return {
      tipo: "Consultado",
      panorama: {
        modo: "Resumido",
        obraCodigo: contexto.codigo,
        obraNome: contexto.nome,
        situacaoObra: contexto.situacao,
        codigoVersaoVigente: versaoVigente?.codigoVersao ?? null,
        totais: calculo.totais,
      },
    };
  }

  return {
    tipo: "Consultado",
    panorama: {
      modo: "Completo",
      obraCodigo: contexto.codigo,
      obraNome: contexto.nome,
      situacaoObra: contexto.situacao,
      codigoVersaoVigente: versaoVigente?.codigoVersao ?? null,
      totais: calculo.totais,
      porCategoria: calculo.porCategoria,
      porEtapa: calculo.porEtapa,
      porAtividade: calculo.porAtividade,
      alertasDesvio: calculo.alertasDesvio,
      alertasOcorrencia: calculo.alertasOcorrencia,
    },
  };
}

export async function obterIndicadorFinanceiroObra(
  deps: Pick<DependenciasPanorama, "orcamentos" | "custos">,
  obraCodigo: string,
): Promise<IndicadorFinanceiroObra> {
  const [orcamento, custos] = await Promise.all([
    deps.orcamentos.obterPorObra(obraCodigo),
    deps.custos.listarPorObra(obraCodigo),
  ]);

  const versaoVigente = orcamento?.versoes.find((v: VersaoOrcamento) => v.vigente) ?? null;
  const calculo = calcularPanoramaFinanceiro({
    obraCodigo,
    obraNome: obraCodigo,
    previsoes: versaoVigente?.previsoes ?? [],
    custos,
    apropriacoes: [],
    alertas: [],
    etapas: [],
    atividades: [],
  });

  return {
    previstoCentavos: calculo.totais.previstoCentavos ?? centavos(0),
    comprometidoCentavos: calculo.totais.comprometidoCentavos ?? centavos(0),
    realizadoCentavos: calculo.totais.realizadoCentavos ?? centavos(0),
  };
}
