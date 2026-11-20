import { requisitar } from "../../../web/clienteHttp.ts";
import { esquemaResultadoManutencao } from "../../entity/esquema-manutencao.ts";
export async function manterItem(
  obra: string,
  recurso: "etapas" | "atividades",
  id: string,
  acao: "editar" | "excluir" | "cancelar",
  dados: unknown,
) {
  const url = `/api/planejamento/obras/${encodeURIComponent(obra)}/${recurso}/${encodeURIComponent(id)}${acao === "cancelar" ? "/cancelamento" : ""}`;
  const resposta = await requisitar(url, {
    method: acao === "editar" ? "PATCH" : acao === "excluir" ? "DELETE" : "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(dados),
  });
  if (resposta.status === 401) throw new Error("Sessão expirada. Entre novamente.");
  if (resposta.status === 403) throw new Error("Seu acesso não permite esta operação.");
  let corpo: unknown;
  try {
    corpo = await resposta.json();
  } catch {
    throw new Error(
      `Resposta inválida da API (HTTP ${resposta.status}). Seus dados foram mantidos.`,
    );
  }
  return esquemaResultadoManutencao.parse(corpo);
}
