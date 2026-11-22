import { z } from "zod";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import type { ContextoObraPlanejamento } from "../../obras/api.ts";
import { paraErrosDeCampo } from "../../compartilhado/erros-de-campo.ts";
import {
  atualizarProgresso,
  calcularIndicadoresPlano,
  calcularProgressoEtapa,
  calcularSituacaoAtividade,
} from "../entity/progresso.ts";
import {
  esquemaAtualizarProgresso,
  type AtualizacaoPersistida,
} from "../entity/esquema-execucao.ts";
import type { Atividade, PlanoExecucao } from "../entity/tipos.ts";
import type { ServicosExecucao } from "./repositorio-execucao.ts";
import {
  podeConsultarEtapas,
  podeManterEtapas,
  obraEncerrada,
  resumoObraPlanejamento,
} from "./permissoes-etapas.ts";
export function podeAtualizarProgresso(c: ContextoObraPlanejamento, a: Atividade): boolean {
  return (
    c.usuario.ativo &&
    (podeManterEtapas(c) ||
      (c.usuario.id === a.responsavelId &&
        (c.papeis.includes("Responsável técnico") || c.papeis.includes("Integrante da equipe"))))
  );
}
function totais(plano: PlanoExecucao, hoje: string) {
  return {
    indicadores: calcularIndicadoresPlano(plano, hoje),
    progressoEtapas: plano.etapas.map((e) => ({
      etapaId: e.id,
      progresso: calcularProgressoEtapa(e, plano.atividades),
    })),
  };
}
export async function consultarExecucao(
  deps: ServicosExecucao,
  u: UsuarioAutenticado | undefined,
  obra: string,
) {
  if (!u?.id) return { tipo: "NaoAutenticado" as const };
  try {
    return await deps.repositorio.transacionar(async (tx) => {
      const c = await deps.obras.consultarContexto(obra, u, true);
      if (!c || !c.usuario.ativo) return { tipo: "AcessoNegado" as const };
      const completo = podeConsultarEtapas(c);
      if (!completo && !c.papeis.includes("Cliente")) return { tipo: "AcessoNegado" as const };
      const plano = await tx.plano(obra);
      const hoje = deps.hoje();
      const t = totais(plano, hoje);
      if (!completo)
        return {
          tipo: "ResumoExecucao" as const,
          obra: resumoObraPlanejamento(c),
          hoje,
          indicadores: t.indicadores,
          marcos: plano.marcos.map((m) => ({
            id: m.id,
            nome: m.nome,
            data: m.data,
            natureza: m.natureza,
            cancelado: m.cancelado,
            ...(m.descricao ? { descricao: m.descricao } : {}),
          })),
        };
      return {
        tipo: "ExecucaoConsultada" as const,
        obra: resumoObraPlanejamento(c),
        hoje,
        plano,
        ...t,
        situacoes: Object.fromEntries(
          plano.atividades.map((a) => [a.id, calcularSituacaoAtividade(a, hoje)]),
        ),
        podeAtualizarIds: plano.atividades
          .filter((a) => !obraEncerrada(c) && !a.cancelada && podeAtualizarProgresso(c, a))
          .map((a) => a.id),
      };
    });
  } catch {
    return { tipo: "FalhaAoConsultar" as const };
  }
}
export async function consultarProgresso(
  deps: ServicosExecucao,
  u: UsuarioAutenticado | undefined,
  obra: string,
  id: string,
) {
  if (!u?.id) return { tipo: "NaoAutenticado" as const };
  if (!z.uuid().safeParse(id).success) return { tipo: "NaoEncontrada" as const };
  try {
    return await deps.repositorio.transacionar(async (tx) => {
      const c = await deps.obras.consultarContexto(obra, u, true);
      if (!c || !podeConsultarEtapas(c)) return { tipo: "AcessoNegado" as const };
      const a = (await tx.plano(obra)).atividades.find((a) => a.id === id);
      if (!a) return { tipo: "NaoEncontrada" as const };
      return {
        tipo: "ProgressoConsultado" as const,
        atividade: a,
        atualizacoes: await tx.historico(obra, id),
        podeAtualizar: !obraEncerrada(c) && !a.cancelada && podeAtualizarProgresso(c, a),
      };
    });
  } catch {
    return { tipo: "FalhaAoConsultar" as const };
  }
}
export async function salvarProgresso(
  deps: ServicosExecucao,
  u: UsuarioAutenticado | undefined,
  obra: string,
  id: string,
  entrada: unknown,
) {
  if (!u?.id) return { tipo: "NaoAutenticado" as const };
  if (!z.uuid().safeParse(id).success) return { tipo: "NaoEncontrada" as const };
  try {
    return await deps.repositorio.transacionar(async (tx) => {
      const c = await deps.obras.consultarContexto(obra, u, true);
      if (!c || !podeConsultarEtapas(c)) return { tipo: "AcessoNegado" as const };
      const plano = await tx.plano(obra);
      const antes = plano.atividades.find((a) => a.id === id);
      if (!antes) return { tipo: "NaoEncontrada" as const };
      if (!podeAtualizarProgresso(c, antes)) return { tipo: "AcessoNegado" as const };
      if (obraEncerrada(c)) return { tipo: "ObraEncerrada" as const };
      if (antes.cancelada) return { tipo: "AtividadeCancelada" as const };
      const v = esquemaAtualizarProgresso.safeParse(entrada);
      if (!v.success) return { tipo: "CamposInvalidos" as const, erros: paraErrosDeCampo(v.error) };
      if (v.data.versao !== antes.versao) return { tipo: "Conflito" as const };
      const r = atualizarProgresso(
        antes,
        { ...v.data, origem: "Planejamento e Execução" },
        { autorId: u.id, instante: deps.agora() },
      );
      if (r.tipo === "AtividadeCancelada") return r;
      if (r.tipo === "DadosInvalidos")
        return {
          tipo: "CamposInvalidos" as const,
          erros: Object.fromEntries(r.problemas.map((p) => [p.campo ?? "formulario", p.mensagem])),
        };
      const atividade = { ...r.atividade, versao: v.data.versao + 1 };
      const atualizacao: AtualizacaoPersistida = {
        ...r.atualizacao,
        id: deps.gerarId(),
        versaoAtividade: atividade.versao,
      };
      const t = totais(
        { ...plano, atividades: plano.atividades.map((a) => (a.id === id ? atividade : a)) },
        deps.hoje(),
      );
      if (!(await tx.gravar(obra, antes, atividade, atualizacao, deps.gerarId())))
        return { tipo: "Conflito" as const };
      return { tipo: "Atualizado" as const, atividade, atualizacao, ...t };
    });
  } catch {
    return { tipo: "FalhaAoGravar" as const };
  }
}
