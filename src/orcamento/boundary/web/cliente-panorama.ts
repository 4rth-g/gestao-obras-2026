import { requisitar } from "../../../web/clienteHttp.ts";
import type {
  AlertaDesvioFinanceiro,
  FiltrosCalculoPanorama,
  LinhaCategoriaFinanceira,
  LinhaConsolidadaFinanceira,
  LinhaEapFinanceira,
} from "../../entity/calcular-panorama.ts";
import type { AlertaFinanceiro, OrigemCusto } from "../../entity/esquema-custo.ts";
import type { CategoriaCusto } from "../../entity/esquema-orcamento.ts";

export type FiltrosConsultaPanorama = FiltrosCalculoPanorama;

export type PanoramaCompletoDto = Readonly<{
  modo: "Completo";
  obraCodigo: string;
  obraNome: string;
  situacaoObra: string;
  codigoVersaoVigente: string | null;
  totais: LinhaConsolidadaFinanceira;
  porCategoria: readonly LinhaCategoriaFinanceira[];
  porEtapa: readonly LinhaEapFinanceira[];
  porAtividade: readonly LinhaEapFinanceira[];
  alertasDesvio: readonly AlertaDesvioFinanceiro[];
  alertasOcorrencia: readonly AlertaFinanceiro[];
}>;

export type PanoramaResumidoDto = Readonly<{
  modo: "Resumido";
  obraCodigo: string;
  obraNome: string;
  situacaoObra: string;
  codigoVersaoVigente: string | null;
  totais: LinhaConsolidadaFinanceira;
}>;

export type RespostaPanoramaFinanceiro = Readonly<{
  tipo: "Consultado";
  panorama: PanoramaCompletoDto | PanoramaResumidoDto;
}>;

async function lerJsonOuErro<T>(resposta: Response, mensagemPadrao: string): Promise<T> {
  const corpo = (await resposta.json().catch(() => null)) as {
    message?: string | string[];
    tipo?: string;
  } | null;

  if (!resposta.ok) {
    const detalhe = Array.isArray(corpo?.message)
      ? corpo.message.join("; ")
      : (corpo?.message ?? corpo?.tipo);
    throw new Error(detalhe || `${mensagemPadrao} (HTTP ${resposta.status})`);
  }

  return corpo as T;
}

export async function consultarPanoramaFinanceiroApi(
  obraCodigo: string,
  filtros?: FiltrosConsultaPanorama,
): Promise<RespostaPanoramaFinanceiro> {
  const params = new URLSearchParams();
  if (filtros?.categoria) params.set("categoria", filtros.categoria as CategoriaCusto);
  if (filtros?.etapaId) params.set("etapaId", filtros.etapaId);
  if (filtros?.atividadeId) params.set("atividadeId", filtros.atividadeId);
  if (filtros?.origem) params.set("origem", filtros.origem as OrigemCusto);
  if (filtros?.dataInicio) params.set("dataInicio", filtros.dataInicio);
  if (filtros?.dataFim) params.set("dataFim", filtros.dataFim);

  const query = params.toString();
  const caminho = `/api/obras/${encodeURIComponent(obraCodigo)}/panorama-financeiro${query ? `?${query}` : ""}`;
  const resposta = await requisitar(caminho);
  return lerJsonOuErro<RespostaPanoramaFinanceiro>(
    resposta,
    "Não foi possível consultar o panorama financeiro",
  );
}
