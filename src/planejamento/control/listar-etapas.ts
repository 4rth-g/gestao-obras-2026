import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import type { ConsultaObrasPlanejamento } from "../../obras/api.ts";
import type { ResultadoListaEtapas, ResultadoListaObras } from "../entity/esquema-etapa.ts";
import { podeConsultarEtapas, resumoObraPlanejamento } from "./permissoes-etapas.ts";
import type { RepositorioEtapas } from "./repositorio-etapas.ts";

export async function listarObrasPlanejamento(
  repositorio: RepositorioEtapas,
  obras: ConsultaObrasPlanejamento,
  usuario: UsuarioAutenticado | undefined,
): Promise<ResultadoListaObras> {
  if (!usuario?.id) return { tipo: "NaoAutenticado" };
  try {
    return await repositorio.transacionar<ResultadoListaObras>(async () => {
      const contextos = await obras.listarContextos(usuario);
      return {
        tipo: "Listadas",
        obras: contextos.filter(podeConsultarEtapas).map(resumoObraPlanejamento),
      };
    });
  } catch {
    return { tipo: "FalhaAoConsultar" };
  }
}

export async function listarEtapas(
  repositorio: RepositorioEtapas,
  obras: ConsultaObrasPlanejamento,
  usuario: UsuarioAutenticado | undefined,
  codigoObra: string,
): Promise<ResultadoListaEtapas> {
  if (!usuario?.id) return { tipo: "NaoAutenticado" };
  try {
    return await repositorio.transacionar<ResultadoListaEtapas>(async (tx) => {
      const contexto = await obras.consultarContexto(codigoObra, usuario, false);
      if (!contexto || !podeConsultarEtapas(contexto)) return { tipo: "AcessoNegado" };
      return {
        tipo: "Listadas",
        obra: resumoObraPlanejamento(contexto),
        etapas: [...(await tx.listar(codigoObra))],
      };
    });
  } catch {
    return { tipo: "FalhaAoConsultar" };
  }
}
