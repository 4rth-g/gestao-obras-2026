import type {
  ResultadoCadastroOrcamento,
  ResultadoConsultaOrcamento,
  ResultadoRevisaoOrcamento,
} from "../../control/gerenciar-orcamento.ts";
import type { DadosCriarOrcamento, DadosRevisarOrcamento } from "../../entity/esquema-orcamento.ts";
import { requisitar } from "../../../web/clienteHttp.ts";

export type ObraResumoWeb = Readonly<{
  codigo: string;
  nome: string;
  cidade: string;
  uf: string;
}>;

export async function buscarObrasParaOrcamento(): Promise<ObraResumoWeb[]> {
  const resposta = await requisitar("/api/obras");
  if (!resposta.ok) throw new Error(`Falha ao listar obras (${resposta.status})`);
  return (await resposta.json()) as ObraResumoWeb[];
}

export async function consultarOrcamento(obraCodigo: string): Promise<ResultadoConsultaOrcamento> {
  const resposta = await requisitar(`/api/obras/${encodeURIComponent(obraCodigo)}/orcamento`);
  if (resposta.status === 401 || resposta.status === 403) return { tipo: "SemPermissao" };
  if (resposta.status === 404) return { tipo: "ObraNaoEncontrada" };
  if (!resposta.ok) throw new Error(`Falha ao consultar orçamento (${resposta.status})`);
  return (await resposta.json()) as ResultadoConsultaOrcamento;
}

export async function enviarCadastroOrcamento(
  dados: DadosCriarOrcamento,
): Promise<ResultadoCadastroOrcamento> {
  const resposta = await requisitar(
    `/api/obras/${encodeURIComponent(dados.obraCodigo)}/orcamento`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(dados),
    },
  );
  if (resposta.status === 401 || resposta.status === 403) return { tipo: "SemPermissao" };
  return (await resposta.json()) as ResultadoCadastroOrcamento;
}

export async function enviarRevisaoOrcamento(
  obraCodigo: string,
  dados: DadosRevisarOrcamento,
): Promise<ResultadoRevisaoOrcamento> {
  const resposta = await requisitar(
    `/api/obras/${encodeURIComponent(obraCodigo)}/orcamento/revisoes`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(dados),
    },
  );
  if (resposta.status === 401 || resposta.status === 403) return { tipo: "SemPermissao" };
  return (await resposta.json()) as ResultadoRevisaoOrcamento;
}
