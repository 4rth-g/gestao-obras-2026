import { requisitar } from "../../../web/clienteHttp.ts";
import { esquemaResultadoMarcos } from "../../entity/esquema-marco.ts";
async function consultar(caminho: string, opcoes?: RequestInit) {
  const r = await requisitar(`/api/planejamento/${caminho}`, opcoes);
  if (r.status === 401) throw new Error("Sessão expirada. Entre novamente.");
  if (r.status === 403) throw new Error("Seu acesso não permite esta operação.");
  let corpo: unknown;
  try {
    corpo = await r.json();
  } catch {
    throw new Error(`Resposta inválida da API (HTTP ${r.status}). Seus dados foram mantidos.`);
  }
  return esquemaResultadoMarcos.parse(corpo);
}
export async function buscarObrasMarcos() {
  const r = await consultar("marcos/obras");
  if (r.tipo !== "ObrasListadas") throw new Error("Não foi possível consultar as Obras.");
  return r.obras;
}
export async function buscarMarcos(obra: string) {
  const r = await consultar(`obras/${encodeURIComponent(obra)}/marcos`);
  if (r.tipo !== "Listados") throw new Error("Não foi possível consultar os Marcos.");
  return r.marcos;
}
export async function buscarApoiosMarcos(obra: string) {
  const r = await consultar(`obras/${encodeURIComponent(obra)}/apoios-marcos`);
  if (r.tipo !== "ApoiosListados")
    throw new Error("Não foi possível consultar os vínculos para Marcos.");
  return r.apoios;
}
export function salvarMarco(
  obra: string,
  acao: "cadastrar" | "editar" | "cancelar",
  dados: unknown,
  id?: string,
) {
  const caminho = `obras/${encodeURIComponent(obra)}/marcos${id ? `/${encodeURIComponent(id)}` : ""}${acao === "cancelar" ? "/cancelamento" : ""}`;
  return consultar(caminho, {
    method: acao === "editar" ? "PATCH" : "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(dados),
  });
}
