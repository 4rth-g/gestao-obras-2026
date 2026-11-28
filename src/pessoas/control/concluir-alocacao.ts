import { z } from "zod";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import type { ConsultaObrasPlanejamento, ConsultaPlanejamento } from "./fontes-alocacao.ts";
export { CONSULTA_OBRAS_PLANEJAMENTO, CONSULTA_PLANEJAMENTO } from "./fontes-alocacao.ts";
import type { RegistroCustos } from "../../orcamento/api.ts";
export { REGISTRO_CUSTOS } from "../../orcamento/api.ts";
export const REPOSITORIO_CONCLUSAO_PESSOAS = Symbol("RepositorioConclusaoPessoas");
export type AlocacaoFinanceira = {
  id: string;
  obra: string;
  atividadeId: string;
  inicio: string;
  fim: string;
  diariaCentavos: number;
  concluida: boolean;
  pessoaId: string;
};
export interface RepositorioConclusaoPessoas {
  transacionar<T>(f: () => Promise<T>): Promise<T>;
  hoje(): string;
  listar(obra: string): Promise<AlocacaoFinanceira[]>;
  concluir(id: string): Promise<void>;
}
export type ServicosConclusaoPessoas = {
  repo: RepositorioConclusaoPessoas;
  obras: ConsultaObrasPlanejamento;
  plano: ConsultaPlanejamento;
  custos: RegistroCustos;
};
export function diasAlocados(inicio: string, fim: string) {
  const n = (Date.parse(`${fim}T00:00:00Z`) - Date.parse(`${inicio}T00:00:00Z`)) / 86400000 + 1;
  if (!Number.isInteger(n) || n < 1) throw new Error("Período inválido");
  return n;
}
async function autorizar(s: ServicosConclusaoPessoas, u: UsuarioAutenticado, obra: string) {
  const c = await s.obras.consultarContexto(obra, u, true);
  return c?.usuario.ativo &&
    (c.usuario.administrador || (c.usuario.gestor && c.papeis.includes("Gestor da obra")))
    ? c
    : undefined;
}
export async function consultarConclusoes(
  s: ServicosConclusaoPessoas,
  u: UsuarioAutenticado,
  obra: string,
) {
  try {
    return await s.repo.transacionar(async () => {
      if (!(await autorizar(s, u, obra))) return { tipo: "SemPermissao" as const };
      return { tipo: "Sucesso" as const, alocacoes: await s.repo.listar(obra) };
    });
  } catch {
    return { tipo: "FalhaAoConsultar" as const };
  }
}
export async function concluirAlocacao(
  s: ServicosConclusaoPessoas,
  u: UsuarioAutenticado,
  obra: string,
  id: string,
) {
  if (!z.uuid().safeParse(id).success) return { tipo: "CamposInvalidos" as const };
  try {
    return await s.repo.transacionar(async () => {
      const c = await autorizar(s, u, obra);
      if (!c) return { tipo: "SemPermissao" as const };
      const a = (await s.repo.listar(obra)).find((a) => a.id === id);
      if (!a) return { tipo: "NaoEncontrado" as const };
      if (a.concluida) return { tipo: "Sucesso" as const, id };
      if (["Concluída", "Cancelada"].includes(c.situacao))
        return { tipo: "ObraEncerrada" as const };
      if (a.fim >= s.repo.hoje()) return { tipo: "PeriodoNaoConcluido" as const };
      const p = await s.plano.consultarPlano(u, obra);
      if (p.tipo !== "PlanoDisponibilizado") return { tipo: "SemPermissao" as const };
      const atividade = p.plano.atividades.find((x) => x.id === a.atividadeId);
      if (!atividade) return { tipo: "AtividadeInvalida" as const };
      await s.custos.realizarAlocacao({
        alocacaoId: a.id,
        origem: "Pessoas",
        obra,
        etapaId: atividade.etapaId,
        atividadeId: a.atividadeId,
        dias: diasAlocados(a.inicio, a.fim),
        diariaCentavos: a.diariaCentavos,
        data: a.fim,
      });
      await s.repo.concluir(id);
      return { tipo: "Sucesso" as const, id };
    });
  } catch {
    return { tipo: "FalhaAoGravar" as const };
  }
}
