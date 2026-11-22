import { requisitar } from "../../../web/clienteHttp.ts";
import {
  esquemaResultadoCadastroEtapa,
  esquemaResultadoListaEtapas,
  esquemaResultadoListaObras,
  type DadosEtapa,
} from "../../entity/esquema-etapa.ts";

async function json(caminho: string, opcoes?: RequestInit): Promise<unknown> {
  const resposta = await requisitar(caminho, opcoes);
  if (resposta.status === 401) throw new Error("Sessão expirada. Entre novamente.");
  if (resposta.status === 403) throw new Error("Seu acesso a esta obra não permite a operação.");
  return resposta.json();
}

export async function buscarObrasPlanejamento() {
  const resultado = esquemaResultadoListaObras.parse(await json("/api/planejamento/obras"));
  if (resultado.tipo !== "Listadas")
    throw new Error("Não foi possível consultar as obras permitidas.");
  return resultado.obras;
}

export async function buscarEtapas(codigo: string) {
  const resultado = esquemaResultadoListaEtapas.parse(
    await json(`/api/planejamento/obras/${encodeURIComponent(codigo)}/etapas`),
  );
  if (resultado.tipo !== "Listadas") throw new Error("Não foi possível consultar as etapas.");
  return resultado;
}

export async function enviarEtapa(codigo: string, dados: DadosEtapa) {
  return esquemaResultadoCadastroEtapa.parse(
    await json(`/api/planejamento/obras/${encodeURIComponent(codigo)}/etapas`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(dados),
    }),
  );
}
