import { z } from "zod";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import type { ConsultaObrasPlanejamento } from "../../obras/api.ts";
import type { RepositorioLinhasBase } from "./repositorio-linhas-base.ts";
import { podeConsultarEtapas } from "./permissoes-etapas.ts";
export const CONSULTA_PLANEJAMENTO = Symbol("ConsultaPlanejamento");
export async function consultarPlanoPublico(
  obras: ConsultaObrasPlanejamento,
  repositorio: RepositorioLinhasBase,
  u: UsuarioAutenticado | undefined,
  obra: string,
  linhaId?: string,
) {
  if (!u?.id) return { tipo: "NaoAutenticado" as const };
  if (linhaId !== undefined && !z.uuid().safeParse(linhaId).success)
    return { tipo: "NaoEncontrada" as const };
  return repositorio.transacionar(async (tx) => {
    const c = await obras.consultarContexto(obra, u, true);
    if (!c || !podeConsultarEtapas(c)) return { tipo: "AcessoNegado" as const };
    if (linhaId !== undefined) {
      const linha = await tx.consultar(obra, linhaId);
      return linha
        ? { tipo: "LinhaDisponibilizada" as const, linhaBase: linha }
        : { tipo: "NaoEncontrada" as const };
    }
    return { tipo: "PlanoDisponibilizado" as const, plano: (await tx.estado(obra)).plano };
  });
}
export interface ConsultaPlanejamento {
  consultarPlano(
    usuario: UsuarioAutenticado,
    obra: string,
    linhaId?: string,
  ): ReturnType<typeof consultarPlanoPublico>;
  consultarIndicadores(
    usuario: UsuarioAutenticado,
    obra: string,
  ): Promise<
    | { tipo: "IndicadoresDisponibilizados"; progressoGeral: number; atividadesAtrasadas: number }
    | { tipo: "NaoAutenticado" | "AcessoNegado" | "FalhaAoConsultar" }
  >;
}
