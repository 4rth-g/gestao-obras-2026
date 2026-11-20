import { requisitar } from "../../../web/clienteHttp.ts";
import { esquemaResultadoLinhasBase } from "../../entity/esquema-linha-base.ts";
export async function consultarLinhasBase(
  obra: string,
  acao: "listar" | "previa" | "comparar" | "aprovar",
  dados?: unknown,
  id?: string,
) {
  const caminho =
    acao === "previa" ? "/previa" : acao === "comparar" ? `/${encodeURIComponent(id ?? "")}` : "";
  const r = await requisitar(
    `/api/planejamento/obras/${encodeURIComponent(obra)}/linhas-base${caminho}`,
    acao === "aprovar"
      ? {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(dados),
        }
      : undefined,
  );
  if (r.status === 401) throw new Error("Sessão expirada. Entre novamente.");
  if (r.status === 403) throw new Error("Seu acesso não permite esta operação em linhas de base.");
  let corpo: unknown;
  try {
    corpo = await r.json();
  } catch {
    throw new Error(`Resposta inválida da API (HTTP ${r.status}). Tente novamente.`);
  }
  return esquemaResultadoLinhasBase.parse(corpo);
}
