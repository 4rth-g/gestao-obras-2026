import { requisitar } from "../../../web/clienteHttp.ts";
import type {
  AlertaFinanceiro,
  Custo,
  ItemLivroRazao,
  OrigemCusto,
  TotaisCustos,
} from "../../entity/esquema-custo.ts";
import type { CategoriaCusto } from "../../entity/esquema-orcamento.ts";

export type RespostaLivroRazao = Readonly<{
  tipo: "Consultado";
  custos: readonly ItemLivroRazao[];
  alertas: readonly AlertaFinanceiro[];
  totais: TotaisCustos;
  podeEstornar: boolean;
  obraEncerrada: boolean;
}>;

export type FiltrosConsultaCustos = Readonly<{
  categoria?: CategoriaCusto;
  etapaId?: string;
  atividadeId?: string;
  origem?: OrigemCusto;
  dataInicio?: string;
  dataFim?: string;
}>;

export type RespostaEstorno = Readonly<{
  tipo: "Estornado";
  estorno: Custo;
  saldoRestanteCentavos: number;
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

export async function consultarLivroRazaoApi(
  obraCodigo: string,
  filtros?: FiltrosConsultaCustos,
): Promise<RespostaLivroRazao> {
  const params = new URLSearchParams();
  if (filtros?.categoria) params.set("categoria", filtros.categoria);
  if (filtros?.etapaId) params.set("etapaId", filtros.etapaId);
  if (filtros?.atividadeId) params.set("atividadeId", filtros.atividadeId);
  if (filtros?.origem) params.set("origem", filtros.origem);
  if (filtros?.dataInicio) params.set("dataInicio", filtros.dataInicio);
  if (filtros?.dataFim) params.set("dataFim", filtros.dataFim);

  const query = params.toString();
  const caminho = `/api/obras/${encodeURIComponent(obraCodigo)}/custos${query ? `?${query}` : ""}`;
  const resposta = await requisitar(caminho);
  return lerJsonOuErro<RespostaLivroRazao>(
    resposta,
    "Não foi possível consultar o livro-razão de custos",
  );
}

export async function estornarCustoApi(
  obraCodigo: string,
  custoId: string,
  dados: { valorCentavos: number; justificativa: string },
): Promise<RespostaEstorno> {
  const resposta = await requisitar(
    `/api/obras/${encodeURIComponent(obraCodigo)}/custos/${encodeURIComponent(custoId)}/estornos`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(dados),
    },
  );
  return lerJsonOuErro<RespostaEstorno>(resposta, "Não foi possível registrar o estorno");
}
