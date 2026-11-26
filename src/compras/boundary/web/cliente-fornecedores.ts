import type {
  ResultadoFornecedor,
  ResultadoHistoricoFornecedor,
} from "../../control/manter-fornecedores.ts";
import type {
  DadosAlteracaoFornecedor,
  DadosCadastroFornecedor,
  Fornecedor,
} from "../../entity/esquema-fornecedor.ts";
import { requisitar } from "../../../web/clienteHttp.ts";

const BASE = "/api/compras/fornecedores";

export async function buscarFornecedores(): Promise<Fornecedor[]> {
  const resposta = await requisitar(BASE);
  if (!resposta.ok) {
    throw new Error(`Falha ao listar fornecedores (${resposta.status})`);
  }
  return (await resposta.json()) as Fornecedor[];
}

export async function enviarCadastroFornecedor(
  dados: DadosCadastroFornecedor,
): Promise<ResultadoFornecedor> {
  const resposta = await requisitar(BASE, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(dados),
  });
  if (resposta.status === 401 || resposta.status === 403) {
    return { tipo: "SemPermissao" };
  }
  return (await resposta.json()) as ResultadoFornecedor;
}

export async function enviarAlteracaoFornecedor(
  id: string,
  dados: DadosAlteracaoFornecedor,
): Promise<ResultadoFornecedor> {
  const resposta = await requisitar(`${BASE}/${encodeURIComponent(id)}`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(dados),
  });
  if (resposta.status === 401 || resposta.status === 403) {
    return { tipo: "SemPermissao" };
  }
  return (await resposta.json()) as ResultadoFornecedor;
}

export async function buscarHistoricoPedidos(
  fornecedorId: string,
): Promise<ResultadoHistoricoFornecedor> {
  const resposta = await requisitar(`${BASE}/${encodeURIComponent(fornecedorId)}/pedidos`);
  if (resposta.status === 401 || resposta.status === 403) {
    return { tipo: "SemPermissao" };
  }
  if (resposta.status === 404) {
    return { tipo: "NaoEncontrado" };
  }
  if (!resposta.ok) {
    throw new Error(`Falha ao consultar histórico de pedidos (${resposta.status})`);
  }
  return (await resposta.json()) as ResultadoHistoricoFornecedor;
}
