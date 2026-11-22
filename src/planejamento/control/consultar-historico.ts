import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import { paraErrosDeCampo } from "../../compartilhado/erros-de-campo.ts";
import { esquemaConsultaHistorico, TAMANHO_PAGINA_HISTORICO } from "../entity/esquema-historico.ts";
import { apresentarHistorico } from "../entity/apresentar-historico.ts";
import { podeConsultarHistorico, resumoObraPlanejamento } from "./permissoes-etapas.ts";
import type { ServicosHistorico } from "./repositorio-historico.ts";
export async function listarObrasHistorico(
  deps: ServicosHistorico,
  u: UsuarioAutenticado | undefined,
) {
  if (!u?.id) return { tipo: "NaoAutenticado" as const };
  try {
    return {
      tipo: "ObrasHistoricoListadas" as const,
      obras: (await deps.obras.listarContextos(u))
        .filter(podeConsultarHistorico)
        .map(resumoObraPlanejamento),
    };
  } catch {
    return { tipo: "FalhaAoConsultar" as const };
  }
}
export async function consultarHistorico(
  deps: ServicosHistorico,
  u: UsuarioAutenticado | undefined,
  obra: string,
  entrada: unknown,
) {
  if (!u?.id) return { tipo: "NaoAutenticado" as const };
  try {
    return await deps.repositorio.transacionar(async (tx) => {
      const c = await deps.obras.consultarContexto(obra, u, true);
      if (!c || !podeConsultarHistorico(c)) return { tipo: "AcessoNegado" as const };
      const v = esquemaConsultaHistorico.safeParse(entrada);
      if (!v.success) return { tipo: "CamposInvalidos" as const, erros: paraErrosDeCampo(v.error) };
      const registros = await tx.listar(obra, v.data.antesDe, TAMANHO_PAGINA_HISTORICO);
      if (!registros)
        return {
          tipo: "CamposInvalidos" as const,
          erros: { antesDe: "Página inexistente neste histórico. Atualize a consulta." },
        };
      const pagina = registros.slice(0, TAMANHO_PAGINA_HISTORICO);
      return {
        tipo: "HistoricoConsultado" as const,
        registros: pagina.map(apresentarHistorico),
        proximaPagina: registros.length > TAMANHO_PAGINA_HISTORICO ? pagina.at(-1)!.id : null,
      };
    });
  } catch {
    return { tipo: "FalhaAoConsultar" as const };
  }
}
