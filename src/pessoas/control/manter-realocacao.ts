import { z } from "zod";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import {
  esquemaOcorrenciaMaoDeObra,
  type OcorrenciaMaoDeObra,
  type SolicitacaoRealocacao,
} from "../entity/realocacao.ts";
import type {
  ConsultaObrasPlanejamento,
  ConsultaPlanejamento,
  RegistroReferenciasEtapa,
  ContextoObraPlanejamento,
} from "./fontes-alocacao.ts";
export const REPOSITORIO_REALOCACAO = Symbol("RepositorioRealocacao");
export interface RepositorioRealocacao {
  exigirTransacao(): void;
  transacionar<T>(f: () => Promise<T>): Promise<T>;
  listar(obra: string): Promise<SolicitacaoRealocacao[]>;
  buscarOrigem(chave: string, ocorrenciaId: string): Promise<SolicitacaoRealocacao[]>;
  inserir(e: OcorrenciaMaoDeObra, impressao: string): Promise<string>;
  atender(id: string, obra: string, autor: string): Promise<SolicitacaoRealocacao>;
  imprimir(valor: string): string;
}
export type ServicosRealocacao = {
  repo: RepositorioRealocacao;
  obras: ConsultaObrasPlanejamento;
  plano: ConsultaPlanejamento;
  referencias: RegistroReferenciasEtapa;
};
function podeAtender(c: ContextoObraPlanejamento | undefined) {
  return (
    !!c?.usuario.ativo &&
    (c.usuario.administrador || (c.usuario.gestor && c.papeis.includes("Gestor da obra")))
  );
}
function encerrada(c: ContextoObraPlanejamento) {
  return c.situacao === "Concluída" || c.situacao === "Cancelada";
}
function publico(s: SolicitacaoRealocacao) {
  const { impressao: _i, ...r } = s;
  void _i;
  return r;
}
export async function receberRealocacao(
  s: ServicosRealocacao,
  u: UsuarioAutenticado | undefined,
  entrada: unknown,
) {
  // O produtor precisa englobar a gravação da ocorrência e o recebimento.
  s.repo.exigirTransacao();
  const v = esquemaOcorrenciaMaoDeObra.safeParse(entrada);
  if (!v.success) return { tipo: "CamposInvalidos" as const };
  const e = v.data;
  if (!u?.id) return { tipo: "AcessoNegado" as const };
  return s.repo.transacionar(async () => {
    const c = await s.obras.consultarContexto(e.obra, u, true);
    if (!c?.usuario.ativo) return { tipo: "AcessoNegado" as const };
    const p = await s.plano.consultarPlano(u, e.obra);
    if (p.tipo !== "PlanoDisponibilizado") return { tipo: "AcessoNegado" as const };
    const a = p.plano.atividades.find((a) => a.id === e.atividadeId);
    if (!a) return { tipo: "AtividadeInvalida" as const };
    const impressao = s.repo.imprimir(JSON.stringify({ ...e, autor: u.id }));
    const anteriores = await s.repo.buscarOrigem(e.chaveOrigem, e.ocorrenciaId);
    if (anteriores.length)
      return anteriores.length === 1 && anteriores[0]!.impressao === impressao
        ? { tipo: "SolicitacaoRecebida" as const, id: anteriores[0]!.id }
        : { tipo: "ChaveReutilizada" as const };
    if (encerrada(c)) return { tipo: "ObraEncerrada" as const };
    const id = await s.repo.inserir(e, impressao);
    await s.referencias.registrar({
      obra: e.obra,
      etapaId: a.etapaId,
      origem: "Externa",
      chave: `Realocacao:${e.ocorrenciaId}`,
    });
    return { tipo: "SolicitacaoRecebida" as const, id };
  });
}
export async function consultarRealocacoes(
  s: ServicosRealocacao,
  u: UsuarioAutenticado | undefined,
  obra: string,
) {
  if (!u?.id || !obra || obra.length > 20) return { tipo: "AcessoNegado" as const };
  try {
    return await s.repo.transacionar(async () => {
      const c = await s.obras.consultarContexto(obra, u, true);
      if (!podeAtender(c)) return { tipo: "AcessoNegado" as const };
      return {
        tipo: "RealocacoesConsultadas" as const,
        encerrada: encerrada(c!),
        solicitacoes: (await s.repo.listar(obra)).map(publico),
      };
    });
  } catch {
    return { tipo: "FalhaAoConsultar" as const };
  }
}
export async function atenderRealocacao(
  s: ServicosRealocacao,
  u: UsuarioAutenticado | undefined,
  obra: string,
  id: string,
) {
  if (!u?.id) return { tipo: "AcessoNegado" as const };
  if (!z.uuid().safeParse(id).success) return { tipo: "CamposInvalidos" as const };
  try {
    return await s.repo.transacionar(async () => {
      const c = await s.obras.consultarContexto(obra, u, true);
      if (!podeAtender(c)) return { tipo: "AcessoNegado" as const };
      const atual = (await s.repo.listar(obra)).find((a) => a.id === id);
      if (!atual) return { tipo: "NaoEncontrada" as const };
      if (atual.situacao === "Atendida")
        return { tipo: "SolicitacaoAtendida" as const, solicitacao: publico(atual) };
      if (encerrada(c!)) return { tipo: "ObraEncerrada" as const };
      return {
        tipo: "SolicitacaoAtendida" as const,
        solicitacao: publico(await s.repo.atender(id, obra, u.id)),
      };
    });
  } catch {
    return { tipo: "FalhaAoGravar" as const };
  }
}
