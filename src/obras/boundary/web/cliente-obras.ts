import type { ResultadoCadastro } from "../../control/cadastrar-obra.ts";
import type { DadosObra, Obra } from "../../entity/esquema-obra.ts";

export async function buscarObras(): Promise<Obra[]> {
  const resposta = await fetch("/api/obras");
  if (!resposta.ok) throw new Error(`Falha ao listar obras (${resposta.status})`);
  return (await resposta.json()) as Obra[];
}

export async function enviarObra(dados: DadosObra): Promise<ResultadoCadastro> {
  const resposta = await fetch("/api/obras", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(dados),
  });
  return (await resposta.json()) as ResultadoCadastro;
}
