import { z } from "zod";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import type { ConsultaObrasPlanejamento } from "../../obras/api.ts";
import type { RepositorioLinhasBase } from "./repositorio-linhas-base.ts";
import { podeConsultarEtapas, podeConsultarReferenciasEap } from "./permissoes-etapas.ts";

export const CONSULTA_PLANEJAMENTO = Symbol("ConsultaPlanejamento");

export type ReferenciaEtapaEap = Readonly<{
  id: string;
  codigo: string;
  nome: string;
  ordem: number;
}>;

export type ReferenciaAtividadeEap = Readonly<{
  id: string;
  codigo: string;
  etapaId: string;
  nome: string;
  cancelada: boolean;
}>;

export type ResultadoReferenciasEap =
  | {
      tipo: "ReferenciasDisponibilizadas";
      etapas: readonly ReferenciaEtapaEap[];
      atividades: readonly ReferenciaAtividadeEap[];
    }
  | { tipo: "NaoAutenticado" | "AcessoNegado" };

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

export async function consultarReferenciasEapPublico(
  obras: ConsultaObrasPlanejamento,
  repositorio: RepositorioLinhasBase,
  u: UsuarioAutenticado | undefined,
  obra: string,
): Promise<ResultadoReferenciasEap> {
  if (!u?.id) return { tipo: "NaoAutenticado" };
  return repositorio.transacionar(async (tx) => {
    const c = await obras.consultarContexto(obra, u, true);
    if (!c || !podeConsultarReferenciasEap(c)) return { tipo: "AcessoNegado" };
    const { plano } = await tx.estado(obra);
    return {
      tipo: "ReferenciasDisponibilizadas",
      etapas: [...plano.etapas]
        .sort((a, b) => a.ordem - b.ordem)
        .map((e) => ({
          id: e.id,
          codigo: e.codigo,
          nome: e.nome,
          ordem: e.ordem,
        })),
      atividades: plano.atividades.map((a) => ({
        id: a.id,
        codigo: a.codigo,
        etapaId: a.etapaId,
        nome: a.nome,
        cancelada: a.cancelada,
      })),
    };
  });
}

export interface ConsultaPlanejamento {
  consultarPlano(
    usuario: UsuarioAutenticado,
    obra: string,
    linhaId?: string,
  ): ReturnType<typeof consultarPlanoPublico>;
  consultarReferenciasEap(
    usuario: UsuarioAutenticado,
    obra: string,
  ): Promise<ResultadoReferenciasEap>;
  consultarIndicadores(
    usuario: UsuarioAutenticado,
    obra: string,
  ): Promise<
    | { tipo: "IndicadoresDisponibilizados"; progressoGeral: number; atividadesAtrasadas: number }
    | { tipo: "NaoAutenticado" | "AcessoNegado" | "FalhaAoConsultar" }
  >;
}
