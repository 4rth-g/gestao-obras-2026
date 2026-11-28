import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import type { Catalogo } from "../entity/cadastros.ts";
import {
  esquemaAlocacao,
  esquemaPeriodo,
  sobrepoe,
  type Alocacao,
  type DadosAlocacao,
} from "../entity/alocacao.ts";
import type {
  ConsultaObrasPlanejamento,
  ConsultaPlanejamento,
  RegistroReferenciasEtapa,
} from "./fontes-alocacao.ts";
export const REPOSITORIO_ALOCACOES = Symbol("RepositorioAlocacoesPessoas");
export interface RepositorioAlocacoes {
  transacionar<T>(f: () => Promise<T>): Promise<T>;
  bloquearCatalogo(): Promise<void>;
  catalogo(): Promise<Catalogo>;
  agenda(): Promise<Alocacao[]>;
  imprimir(valor: string): string;
  inserir(
    obra: string,
    autor: string,
    d: DadosAlocacao,
    pessoas: readonly { id: string; diariaCentavos: number }[],
    impressao: string,
  ): Promise<string[]>;
}
export type ServicosAlocacao = {
  repo: RepositorioAlocacoes;
  obras: ConsultaObrasPlanejamento;
  plano: ConsultaPlanejamento;
  referencias: RegistroReferenciasEtapa;
};
async function contexto(s: ServicosAlocacao, u: UsuarioAutenticado | undefined, obra: string) {
  if (!u?.id || !obra.trim() || obra.length > 20) return undefined;
  const c = await s.obras.consultarContexto(obra, u, true);
  return c?.usuario.ativo &&
    (c.usuario.administrador || (c.usuario.gestor && c.papeis.includes("Gestor da obra")))
    ? c
    : undefined;
}
export async function consultarAlocacoes(
  s: ServicosAlocacao,
  u: UsuarioAutenticado | undefined,
  obra: string,
) {
  try {
    return await s.repo.transacionar(async () => {
      const c = await contexto(s, u, obra);
      if (!c || !u) return { tipo: "AcessoNegado" as const };
      const p = await s.plano.consultarPlano(u, obra);
      if (p.tipo !== "PlanoDisponibilizado") return { tipo: "AcessoNegado" as const };
      await s.repo.bloquearCatalogo();
      const catalogo = await s.repo.catalogo();
      const agenda = await s.repo.agenda();
      return {
        tipo: "AlocacoesConsultadas" as const,
        encerrada: c.situacao === "Concluída" || c.situacao === "Cancelada",
        atividades: p.plano.atividades.map((a) => ({
          id: a.id,
          codigo: a.codigo,
          nome: a.nome,
          inicioPlanejado: a.inicioPlanejado,
          terminoPlanejado: a.terminoPlanejado,
          cancelada: a.cancelada,
        })),
        pessoas: catalogo.pessoas.map((p) => ({
          id: p.id,
          nome: p.nome,
          ativo: p.ativo,
          qualificacoes: p.qualificacoes,
        })),
        equipes: catalogo.equipes.map((e) => ({
          id: e.id,
          nome: e.nome,
          ativo: e.ativo,
          membros: e.membros,
        })),
        // Agenda global informa apenas identificadores e datas necessários ao conflito, sem CPF ou diária.
        agenda: agenda.map((a) => ({
          id: a.id,
          codigo: a.codigo,
          atividadeId: a.atividadeId,
          pessoaId: a.pessoaId,
          inicio: a.inicio,
          fim: a.fim,
          daObra: a.obra === obra,
        })),
      };
    });
  } catch {
    return { tipo: "FalhaAoConsultar" as const };
  }
}
export async function alocarPessoas(
  s: ServicosAlocacao,
  u: UsuarioAutenticado | undefined,
  obra: string,
  entrada: unknown,
) {
  const v = esquemaAlocacao.safeParse(entrada);
  if (!v.success) return { tipo: "CamposInvalidos" as const };
  const d = v.data;
  try {
    return await s.repo.transacionar(async () => {
      const c = await contexto(s, u, obra);
      if (!c || !u) return { tipo: "AcessoNegado" as const };
      if (c.situacao === "Concluída" || c.situacao === "Cancelada")
        return { tipo: "ObraEncerrada" as const };
      const p = await s.plano.consultarPlano(u, obra);
      if (p.tipo !== "PlanoDisponibilizado") return { tipo: "AcessoNegado" as const };
      const a = p.plano.atividades.find((a) => a.id === d.atividadeId);
      if (!a) return { tipo: "AtividadeInvalida" as const };
      if (a.cancelada) return { tipo: "AtividadeCancelada" as const };
      await s.repo.bloquearCatalogo();
      const catalogo = await s.repo.catalogo();
      const agenda = await s.repo.agenda();
      const impressao = s.repo.imprimir(JSON.stringify({ obra, autor: u.id, ...d }));
      const anteriores = agenda.filter((a) => a.chaveComando === d.chaveComando);
      if (anteriores.length)
        return anteriores.every((a) => a.impressao === impressao)
          ? { tipo: "AlocacaoGravada" as const, ids: anteriores.map((a) => a.id).sort() }
          : { tipo: "ChaveReutilizada" as const };
      const equipe = d.equipeId
        ? catalogo.equipes.find((e) => e.id === d.equipeId && e.ativo)
        : undefined;
      if (d.equipeId && !equipe) return { tipo: "EquipeInvalida" as const };
      const ids = d.pessoaId ? [d.pessoaId] : (equipe?.membros ?? []);
      const pessoas = ids.map((id) => catalogo.pessoas.find((p) => p.id === id && p.ativo));
      if (!pessoas.length || pessoas.some((p) => !p)) return { tipo: "PessoaInativa" as const };
      const conflitos = pessoas.flatMap((p) =>
        agenda
          .filter((a) => a.pessoaId === p!.id && sobrepoe(a, d))
          .map((a) => ({
            pessoa: p!.nome,
            atividadeId: a.atividadeId,
            atividade: a.atividade,
            inicio: a.inicio,
            fim: a.fim,
          })),
      );
      if (conflitos.length) return { tipo: "ConflitoAgenda" as const, conflitos };
      const salvos = await s.repo.inserir(
        obra,
        u.id,
        d,
        pessoas.map((p) => ({ id: p!.id, diariaCentavos: p!.diariaCentavos })),
        impressao,
      );
      await s.referencias.registrar({
        obra,
        etapaId: a.etapaId,
        origem: "Externa",
        chave: `Pessoas:${d.chaveComando}`,
      });
      return { tipo: "AlocacaoGravada" as const, ids: [...salvos].sort() };
    });
  } catch {
    return { tipo: "FalhaAoGravar" as const };
  }
}
export async function disponibilidadePessoa(
  s: ServicosAlocacao,
  u: UsuarioAutenticado | undefined,
  obra: string,
  pessoaId: string,
  periodo: unknown,
) {
  const v = esquemaPeriodo.safeParse(periodo);
  if (!v.success) return { tipo: "CamposInvalidos" as const };
  return s.repo.transacionar(async () => {
    if (!(await contexto(s, u, obra))) return { tipo: "AcessoNegado" as const };
    await s.repo.bloquearCatalogo();
    const p = (await s.repo.catalogo()).pessoas.find((p) => p.id === pessoaId);
    if (!p) return { tipo: "PessoaInvalida" as const };
    const conflitos = (await s.repo.agenda())
      .filter((a) => a.pessoaId === pessoaId && sobrepoe(a, v.data))
      .map((a) => ({ atividadeId: a.atividadeId, inicio: a.inicio, fim: a.fim }));
    return {
      tipo: "DisponibilidadeConsultada" as const,
      pessoaId,
      ativa: p.ativo,
      disponivel: p.ativo && !conflitos.length,
      qualificacoes: p.qualificacoes,
      conflitos,
    };
  });
}
