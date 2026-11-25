import type { ResultadoCadastro } from "../../control/cadastrar-obra.ts";
import type { DadosObra, ResumoObra } from "../../entity/esquema-obra.ts";
import { requisitar } from "../../../web/clienteHttp.ts";

export async function buscarObras(): Promise<ResumoObra[]> {
  const resposta = await requisitar("/api/obras");
  if (!resposta.ok) throw new Error(`Falha ao listar obras (${resposta.status})`);
  return (await resposta.json()) as ResumoObra[];
}

/** Além dos resultados do caso de uso, a API pode recusar por falta de login ou de perfil. */
export type RespostaCadastro = ResultadoCadastro | { tipo: "SemPermissao" };

export async function enviarObra(dados: DadosObra): Promise<RespostaCadastro> {
  const resposta = await requisitar("/api/obras", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(dados),
  });
  if (resposta.status === 401 || resposta.status === 403) return { tipo: "SemPermissao" };
  return (await resposta.json()) as ResultadoCadastro;
}
