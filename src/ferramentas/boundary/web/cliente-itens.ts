import { requisitar } from "../../../web/clienteHttp.ts";
import type { DadosCadastroItemMaquinario } from "../../entity/esquema-item-maquinario.ts";
import type { DadosAlteracaoItemMaquinario } from "../../entity/esquema-alteracao-item-maquinario.ts";
import type {
  FiltrosListagemItens,
  ItemResumoMaquinario,
} from "../../entity/esquema-listagem-itens.ts";

const BASE = "/api/ferramentas/itens";

export type RespostaOperacaoFER = {
  tipo: string;
  id?: string;
  campos?: string[];
  status?: number;
};

async function enviar(
  url: string,
  metodo: "POST" | "PUT" | "DELETE",
  dados?: unknown,
): Promise<RespostaOperacaoFER> {
  const resposta = await requisitar(url, {
    method: metodo,
    ...(dados === undefined
      ? {}
      : {
          headers: { "content-type": "application/json" },
          body: JSON.stringify(dados),
        }),
  });

  if ([401, 403].includes(resposta.status)) {
    return { tipo: "SemPermissao" };
  }

  if (resposta.status === 503) {
    return { tipo: "IntegracaoIndisponivel" };
  }

  try {
    const resultado = (await resposta.json()) as RespostaOperacaoFER;
    if (resultado && typeof resultado.tipo === "string") {
      return resultado;
    }
  } catch {
    // Resposta sem corpo JSON.
  }

  return { tipo: "FalhaHttp", status: resposta.status };
}

// UC-FER-01 / T-FER-1 — Listagem.
export async function buscarItens(
  filtros: FiltrosListagemItens = {},
): Promise<ItemResumoMaquinario[]> {
  const parametros = new URLSearchParams();

  if (filtros.situacao) parametros.set("situacao", filtros.situacao);
  if (filtros.tipo) parametros.set("tipo", filtros.tipo);
  if (filtros.categoria) parametros.set("categoria", filtros.categoria);

  const consulta = parametros.toString();
  const resposta = await requisitar(consulta ? `${BASE}?${consulta}` : BASE);

  if (!resposta.ok) {
    throw new Error(`Falha ao listar itens (${resposta.status})`);
  }

  return (await resposta.json()) as ItemResumoMaquinario[];
}

// UC-FER-01 / T-FER-2 — Cadastro e alteração.
export function cadastrarItem(dados: DadosCadastroItemMaquinario) {
  return enviar(BASE, "POST", dados);
}

export function alterarItem(id: string, dados: DadosAlteracaoItemMaquinario) {
  return enviar(`${BASE}/${encodeURIComponent(id)}`, "PUT", dados);
}

// UC-FER-01 / RF-FER-02 — Qualificações exigidas.
export async function buscarQualificacoes(itemId: string): Promise<string[]> {
  const resposta = await requisitar(`${BASE}/${encodeURIComponent(itemId)}/qualificacoes`);

  if (!resposta.ok) {
    throw new Error(`Falha ao listar qualificações (${resposta.status})`);
  }

  return (await resposta.json()) as string[];
}

export function incluirQualificacao(itemId: string, qualificacaoId: string) {
  return enviar(`${BASE}/${encodeURIComponent(itemId)}/qualificacoes`, "POST", { qualificacaoId });
}

export function removerQualificacao(itemId: string, qualificacaoId: string) {
  return enviar(
    `${BASE}/${encodeURIComponent(itemId)}/qualificacoes/${encodeURIComponent(qualificacaoId)}`,
    "DELETE",
  );
}
