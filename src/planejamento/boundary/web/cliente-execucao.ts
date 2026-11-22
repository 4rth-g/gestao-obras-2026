import { requisitar } from "../../../web/clienteHttp.ts";
import { esquemaResultadoExecucao } from "../../entity/esquema-execucao.ts";
export async function requisitarExecucao(
  obra: string,
  acao: "consultar" | "historico" | "atualizar",
  id?: string,
  dados?: unknown,
) {
  const recurso =
    acao === "consultar" ? "execucao" : `atividades/${encodeURIComponent(id ?? "")}/progresso`;
  const r = await requisitar(
    `/api/planejamento/obras/${encodeURIComponent(obra)}/${recurso}`,
    acao === "atualizar"
      ? {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(dados),
        }
      : undefined,
  );
  if (r.status === 401) throw new Error("Sessão expirada. Entre novamente.");
  if (r.status === 403)
    throw new Error("Seu acesso não permite consultar ou atualizar esta Atividade.");
  let corpo: unknown;
  try {
    corpo = await r.json();
  } catch {
    throw new Error(`Resposta inválida da API (HTTP ${r.status}). Seus dados foram mantidos.`);
  }
  return esquemaResultadoExecucao.parse(corpo);
}
