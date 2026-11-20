import { requisitar } from "../../../web/clienteHttp.ts";
import { esquemaResultadoDependencias } from "../../entity/esquema-dependencia.ts";
async function consultar(obra: string, opcoes?: RequestInit, id?: string) {
  const r = await requisitar(
    `/api/planejamento/obras/${encodeURIComponent(obra)}/dependencias${id ? `/${encodeURIComponent(id)}` : ""}`,
    opcoes,
  );
  if (r.status === 401) throw new Error("Sessão expirada. Entre novamente.");
  if (r.status === 403) throw new Error("Seu acesso não permite consultar ou manter Dependências.");
  let corpo: unknown;
  try {
    corpo = await r.json();
  } catch {
    throw new Error(`Resposta inválida da API (HTTP ${r.status}). Seus dados foram mantidos.`);
  }
  return esquemaResultadoDependencias.parse(corpo);
}
export async function buscarDependencias(obra: string) {
  const r = await consultar(obra);
  if (r.tipo !== "Listadas") throw new Error("Não foi possível consultar as Dependências.");
  return r;
}
export function salvarDependencia(
  obra: string,
  acao: "cadastrar" | "editar" | "excluir",
  dados: unknown,
  id?: string,
) {
  return consultar(
    obra,
    {
      method: acao === "cadastrar" ? "POST" : acao === "editar" ? "PATCH" : "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(dados),
    },
    id,
  );
}
