import { requisitar } from "../../../web/clienteHttp.ts";
import { esquemaResultadoAtividades, type DadosAtividade } from "../../entity/esquema-atividade.ts";
async function consultar(codigo: string, recurso: string, opcoes?: RequestInit) {
  const resposta = await requisitar(
    `/api/planejamento/obras/${encodeURIComponent(codigo)}/${recurso}`,
    opcoes,
  );
  if (resposta.status === 401) throw new Error("Sessão expirada. Entre novamente.");
  if (resposta.status === 403) throw new Error("Seu acesso não permite esta operação.");
  let corpo: unknown;
  try {
    corpo = await resposta.json();
  } catch {
    throw new Error(
      `A API retornou uma resposta inválida (HTTP ${resposta.status}). Seus dados foram mantidos para nova tentativa.`,
    );
  }
  return esquemaResultadoAtividades.parse(corpo);
}
export async function buscarAtividades(codigo: string) {
  const r = await consultar(codigo, "atividades");
  if (r.tipo !== "Listadas") throw new Error("Não foi possível consultar as Atividades.");
  return r.atividades;
}
export async function buscarResponsaveis(codigo: string) {
  const r = await consultar(codigo, "responsaveis-planejamento");
  if (r.tipo !== "ResponsaveisListados")
    throw new Error("Não foi possível consultar os responsáveis.");
  return r.responsaveis;
}
export function enviarAtividade(codigo: string, dados: DadosAtividade) {
  return consultar(codigo, "atividades", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(dados),
  });
}
