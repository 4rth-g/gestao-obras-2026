import { requisitar } from "../../../web/clienteHttp.ts";
import { esquemaResultadoHistorico } from "../../entity/esquema-historico.ts";
async function ler(caminho: string) {
  const r = await requisitar(`/api/planejamento/${caminho}`);
  if (r.status === 401) throw new Error("Sessão expirada. Entre novamente.");
  if (r.status === 403)
    throw new Error("Seu acesso não permite consultar o histórico geral desta Obra.");
  let dados: unknown;
  try {
    dados = await r.json();
  } catch {
    throw new Error(`Resposta inválida da API (HTTP ${r.status}). Tente atualizar o histórico.`);
  }
  const resultado = esquemaResultadoHistorico.parse(dados);
  if (resultado.tipo === "CamposInvalidos")
    throw new Error(Object.values(resultado.erros).join(" "));
  return resultado;
}
export async function buscarObrasHistorico() {
  const r = await ler("historico/obras");
  if (r.tipo !== "ObrasHistoricoListadas")
    throw new Error("Não foi possível consultar as Obras do histórico.");
  return r.obras;
}
export async function buscarHistorico(obra: string, antesDe?: string) {
  const query = antesDe ? `?${new URLSearchParams({ antesDe })}` : "";
  const r = await ler(`obras/${encodeURIComponent(obra)}/historico${query}`);
  if (r.tipo !== "HistoricoConsultado") throw new Error("Não foi possível consultar o histórico.");
  return r;
}
