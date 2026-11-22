import { z } from "zod";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import { paraErrosDeCampo } from "../../compartilhado/erros-de-campo.ts";
import {
  esquemaVersao,
  esquemaEdicaoEtapa,
  esquemaEdicaoAtividade,
  esquemaCancelamentoAtividade,
  type ResultadoManutencao,
} from "../entity/esquema-manutencao.ts";
import { normalizarNomeEtapa } from "../entity/esquema-etapa.ts";
import { cancelarAtividade } from "../entity/estrutura-plano.ts";
import type { Etapa, Atividade } from "../entity/tipos.ts";
import { obraEncerrada, podeManterEtapas } from "./permissoes-etapas.ts";
import type { DependenciasManutencao, TransacaoManutencao } from "./repositorio-manutencao.ts";

async function executar(
  deps: DependenciasManutencao,
  usuario: UsuarioAutenticado | undefined,
  obra: string,
  id: string,
  acao: (tx: TransacaoManutencao) => Promise<ResultadoManutencao>,
): Promise<ResultadoManutencao> {
  if (!usuario?.id) return { tipo: "NaoAutenticado" };
  if (!z.uuid().safeParse(id).success)
    return { tipo: "CamposInvalidos", erros: { id: "Identificador inválido." } };
  try {
    return await deps.repositorio.transacionar(async (tx) => {
      const contexto = await deps.obras.consultarContexto(obra, usuario, true);
      if (!contexto || !podeManterEtapas(contexto)) return { tipo: "AcessoNegado" };
      if (obraEncerrada(contexto)) return { tipo: "ObraEncerrada" };
      return acao(tx);
    });
  } catch {
    return { tipo: "FalhaAoGravar" };
  }
}
function historico(
  deps: DependenciasManutencao,
  usuario: UsuarioAutenticado | undefined,
  obra: string,
  acao: string,
  antes: Etapa | Atividade,
  depois?: Etapa | Atividade,
) {
  return {
    id: deps.gerarId(),
    obra,
    autorId: usuario?.id ?? "",
    instante: deps.agora(),
    acao,
    antes,
    ...(depois ? { depois } : {}),
  };
}
export async function editarEtapa(
  deps: DependenciasManutencao,
  usuario: UsuarioAutenticado | undefined,
  obra: string,
  id: string,
  entrada: unknown,
): Promise<ResultadoManutencao> {
  return executar(deps, usuario, obra, id, async (tx) => {
    const v = esquemaEdicaoEtapa.safeParse(entrada);
    if (!v.success) return { tipo: "CamposInvalidos", erros: paraErrosDeCampo(v.error) };
    const antes = await tx.consultarEtapa(obra, id);
    if (!antes) return { tipo: "NaoEncontrada" };
    if ((antes.versao ?? 1) !== v.data.versao) return { tipo: "Conflito" };
    const contexto = await deps.obras.consultarContexto(obra, usuario!, false);
    if (!contexto) return { tipo: "AcessoNegado" };
    const erros: Record<string, string> = {};
    if (v.data.inicioPlanejado < contexto.inicioPrevisto)
      erros.inicioPlanejado = "Início fora das datas da Obra.";
    if (v.data.terminoPlanejado > contexto.terminoPrevisto)
      erros.terminoPlanejado = "Término fora das datas da Obra.";
    const filhas = await tx.atividadesDaEtapa(obra, id);
    if (
      filhas.some(
        (a) =>
          a.inicioPlanejado < v.data.inicioPlanejado ||
          a.terminoPlanejado > v.data.terminoPlanejado,
      )
    )
      erros.inicioPlanejado = "As datas precisam conter todas as Atividades, inclusive canceladas.";
    if (Object.keys(erros).length) return { tipo: "CamposInvalidos", erros };
    if (await tx.existeNomeEtapa(obra, normalizarNomeEtapa(v.data.nome), id))
      return { tipo: "NomeEmUso" };
    const depois: Etapa = { ...antes, ...v.data, versao: v.data.versao + 1 };
    if (!(await tx.alterarEtapa(obra, antes, depois))) return { tipo: "Conflito" };
    await tx.registrarHistorico(historico(deps, usuario, obra, "Etapa alterada", antes, depois));
    return { tipo: "Alterada" };
  });
}
export async function excluirEtapa(
  deps: DependenciasManutencao,
  usuario: UsuarioAutenticado | undefined,
  obra: string,
  id: string,
  entrada: unknown,
): Promise<ResultadoManutencao> {
  return executar(deps, usuario, obra, id, async (tx) => {
    const v = esquemaVersao.safeParse(entrada);
    if (!v.success) return { tipo: "CamposInvalidos", erros: paraErrosDeCampo(v.error) };
    const antes = await tx.consultarEtapa(obra, id);
    if (!antes) return { tipo: "NaoEncontrada" };
    if ((antes.versao ?? 1) !== v.data.versao) return { tipo: "Conflito" };
    if ((await tx.atividadesDaEtapa(obra, id)).length || (await tx.temReferenciaEtapa(obra, id)))
      return { tipo: "EtapaReferenciada" };
    const resultado = await tx.excluirEtapa(obra, antes);
    if (resultado === "Conflito") return { tipo: "Conflito" };
    if (resultado === "Referenciada") return { tipo: "EtapaReferenciada" };
    await tx.registrarHistorico(historico(deps, usuario, obra, "Etapa excluída", antes));
    return { tipo: "Excluida" };
  });
}
export async function editarAtividade(
  deps: DependenciasManutencao,
  usuario: UsuarioAutenticado | undefined,
  obra: string,
  id: string,
  entrada: unknown,
): Promise<ResultadoManutencao> {
  return executar(deps, usuario, obra, id, async (tx) => {
    const v = esquemaEdicaoAtividade.safeParse(entrada);
    if (!v.success) return { tipo: "CamposInvalidos", erros: paraErrosDeCampo(v.error) };
    const antes = await tx.consultarAtividade(obra, id);
    if (!antes) return { tipo: "NaoEncontrada" };
    if ((antes.versao ?? 1) !== v.data.versao) return { tipo: "Conflito" };
    if (antes.cancelada) return { tipo: "AtividadeCancelada" };
    const etapa = await tx.consultarEtapa(obra, v.data.etapaId);
    if (!etapa)
      return { tipo: "CamposInvalidos", erros: { etapaId: "Selecione uma Etapa desta Obra." } };
    const erros: Record<string, string> = {};
    if (v.data.inicioPlanejado < etapa.inicioPlanejado)
      erros.inicioPlanejado = "Início fora da Etapa.";
    if (v.data.terminoPlanejado > etapa.terminoPlanejado)
      erros.terminoPlanejado = "Término fora da Etapa.";
    if (
      !(await deps.obras.listarResponsaveis(obra, true)).some((r) => r.id === v.data.responsavelId)
    )
      erros.responsavelId = "Responsável precisa ter vínculo ativo na Obra.";
    if (Object.keys(erros).length) return { tipo: "CamposInvalidos", erros };
    const depois: Atividade = { ...antes, ...v.data, versao: v.data.versao + 1 };
    if (!(await tx.alterarAtividade(obra, antes, depois))) return { tipo: "Conflito" };
    await tx.registrarHistorico(
      historico(deps, usuario, obra, "Atividade alterada", antes, depois),
    );
    return { tipo: "Alterada" };
  });
}
export async function cancelarAtividadePersistida(
  deps: DependenciasManutencao,
  usuario: UsuarioAutenticado | undefined,
  obra: string,
  id: string,
  entrada: unknown,
): Promise<ResultadoManutencao> {
  return executar(deps, usuario, obra, id, async (tx) => {
    const v = esquemaCancelamentoAtividade.safeParse(entrada);
    if (!v.success) return { tipo: "CamposInvalidos", erros: paraErrosDeCampo(v.error) };
    const antes = await tx.consultarAtividade(obra, id);
    if (!antes) return { tipo: "NaoEncontrada" };
    if ((antes.versao ?? 1) !== v.data.versao) return { tipo: "Conflito" };
    const resultado = cancelarAtividade(antes, v.data.motivo);
    if (resultado.tipo === "JaCancelada") return resultado;
    if (resultado.tipo !== "Cancelada")
      return { tipo: "CamposInvalidos", erros: { motivo: "Informe de 10 a 500 caracteres." } };
    const depois = { ...resultado.atividade, versao: v.data.versao + 1 };
    if (!(await tx.alterarAtividade(obra, antes, depois))) return { tipo: "Conflito" };
    await tx.registrarHistorico(
      historico(deps, usuario, obra, "Atividade cancelada", antes, depois),
    );
    return { tipo: "Cancelada" };
  });
}
