import { z } from "zod";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import {
  esquemaOcorrencia,
  esquemaSituacaoOcorrencia,
  proximaSituacao,
  type Ocorrencia,
} from "../entity/ocorrencia.ts";
import { somarDiasUteis } from "./fonte-planejamento.ts";
import type { ServicosOcorrencia, EntregaOcorrencia } from "./contratos-ocorrencia.ts";
export async function autorizarOcorrencia(
  s: ServicosOcorrencia,
  u: UsuarioAutenticado | undefined,
  obra: string,
  acao: "ler" | "registrar" | "situacao",
) {
  if (!u?.id || !obra.trim() || obra.length > 20) return undefined;
  const c = await s.obras.consultarContexto(obra, u, true);
  if (!c?.usuario.ativo) return undefined;
  const tecnico = c.papeis.includes("Responsável técnico");
  const permitido =
    c.usuario.administrador ||
    tecnico ||
    (acao !== "situacao" && c.papeis.includes("Integrante da equipe")) ||
    (acao === "ler" && c.usuario.gestor && c.papeis.includes("Gestor da obra"));
  return permitido ? c : undefined;
}
const publico = (o: Ocorrencia) => {
  const { impressao: _i, chaveComando: _c, ...r } = o;
  void _i;
  void _c;
  return r;
};
export async function consultarOcorrencias(
  s: ServicosOcorrencia,
  u: UsuarioAutenticado | undefined,
  obra: string,
) {
  try {
    return await s.repo.transacionar(async () => {
      const c = await autorizarOcorrencia(s, u, obra, "ler");
      if (!c || !u) return { tipo: "AcessoNegado" as const };
      const p = await s.plano.consultarPlano(u, obra);
      if (p.tipo !== "PlanoDisponibilizado") return { tipo: "AcessoNegado" as const };
      return {
        tipo: "OcorrenciasConsultadas" as const,
        ocorrencias: (await s.repo.listar(obra)).map(publico),
        historico: await s.repo.historico(obra),
        evidencias: (await s.repo.evidencias(obra)).map((e) => ({
          id: e.id,
          ocorrenciaId: e.ocorrenciaId,
          tipo: e.tipo,
          mime: e.mime,
          tamanho: e.tamanho,
          hash: e.hash,
        })),
        etapas: p.plano.etapas,
        atividades: p.plano.atividades,
        podeRegistrar:
          c.usuario.administrador ||
          c.papeis.some((p) => p === "Responsável técnico" || p === "Integrante da equipe"),
        podeAlterarSituacao: c.usuario.administrador || c.papeis.includes("Responsável técnico"),
        encerrada: c.situacao === "Concluída" || c.situacao === "Cancelada",
        financeiroConectado: !!s.financeiro,
        repasses: (await s.repo.entregas(obra)).map((e) => ({
          id: e.id,
          ocorrenciaId: e.ocorrenciaId,
          destino: e.destino,
          entregue: e.entregue,
          tentativas: e.tentativas,
        })),
      };
    });
  } catch {
    return { tipo: "FalhaAoConsultar" as const };
  }
}
export async function registrarOcorrencia(
  s: ServicosOcorrencia,
  u: UsuarioAutenticado | undefined,
  obra: string,
  entrada: unknown,
) {
  const v = esquemaOcorrencia.safeParse(entrada);
  if (!v.success)
    return {
      tipo: "CamposInvalidos" as const,
      campos: v.error.issues.map((i) => ({ campo: i.path.join("."), mensagem: i.message })),
    };
  const d = v.data;
  try {
    return await s.repo.transacionar(async () => {
      const c = await autorizarOcorrencia(s, u, obra, "registrar");
      if (!c || !u) return { tipo: "AcessoNegado" as const };
      const impressao = s.repo.imprimir(JSON.stringify({ obra, autor: u.id, ...d }));
      const anterior = await s.repo.comando(d.chaveComando);
      if (anterior)
        return anterior.impressao === impressao
          ? { tipo: "OcorrenciaRegistrada" as const, id: anterior.id, codigo: anterior.codigo }
          : { tipo: "ChaveReutilizada" as const };
      if (c.situacao === "Concluída" || c.situacao === "Cancelada")
        return { tipo: "ObraEncerrada" as const };
      const p = await s.plano.consultarPlano(u, obra);
      if (p.tipo !== "PlanoDisponibilizado") return { tipo: "AcessoNegado" as const };
      const a = d.atividadeId ? p.plano.atividades.find((a) => a.id === d.atividadeId) : undefined;
      if ((d.atividadeId && !a) || (d.etapaId && !p.plano.etapas.some((t) => t.id === d.etapaId)))
        return { tipo: "AlvoInvalido" as const };
      if (a?.cancelada) return { tipo: "AtividadeCancelada" as const };
      if (d.corrigeId && !(await s.repo.listar(obra)).some((o) => o.id === d.corrigeId))
        return { tipo: "CorrecaoInvalida" as const };
      let termino = s.repo.hoje();
      try {
        if (d.impactoDias > 0) termino = somarDiasUteis(s.repo.hoje(), d.impactoDias - 1);
      } catch {
        return { tipo: "PeriodoInvalido" as const };
      }
      const o = await s.repo.inserir(obra, u.id, d, impressao);
      if (d.impactoDias > 0)
        await s.repo.agendar(o.id, obra, "Planejamento", u, {
          tipo: "OcorrenciaPrazo",
          obra,
          chaveOrigem: o.codigo,
          ...(d.atividadeId ? { atividadeId: d.atividadeId } : {}),
          ...(d.etapaId ? { etapaId: d.etapaId } : {}),
          descricao: d.descricao,
          inicio: o.dataReferencia,
          termino,
        });
      if (d.indisponibilidadePessoal)
        await s.repo.agendar(o.id, obra, "Pessoas", u, {
          tipo: "OcorrenciaMaoDeObra",
          obra,
          chaveOrigem: o.codigo,
          ocorrenciaId: o.id,
          atividadeId: d.atividadeId,
          motivo: d.descricao,
        });
      if (d.impactoCentavos > 0)
        await s.repo.agendar(o.id, obra, "Orçamento", u, {
          obra,
          ocorrenciaId: o.id,
          chaveOrigem: o.codigo,
          estimativaCentavos: d.impactoCentavos,
          mensagem: d.descricao,
        });
      const etapaId = a?.etapaId ?? d.etapaId;
      if (etapaId)
        await s.referencias.registrar({
          obra,
          etapaId,
          origem: "Externa",
          chave: `Ocorrencia:${o.id}`,
        });
      await entregarDaOcorrencia(s, obra, o.id);
      return { tipo: "OcorrenciaRegistrada" as const, id: o.id, codigo: o.codigo };
    });
  } catch {
    return { tipo: "FalhaNaIntegracaoOuGravacao" as const };
  }
}
export async function mudarSituacaoOcorrencia(
  s: ServicosOcorrencia,
  u: UsuarioAutenticado | undefined,
  obra: string,
  id: string,
  entrada: unknown,
) {
  const v = esquemaSituacaoOcorrencia.safeParse(entrada);
  if (!v.success || !z.uuid().safeParse(id).success) return { tipo: "CamposInvalidos" as const };
  try {
    return await s.repo.transacionar(async () => {
      const c = await autorizarOcorrencia(s, u, obra, "situacao");
      if (!c || !u) return { tipo: "AcessoNegado" as const };
      const o = (await s.repo.listar(obra)).find((o) => o.id === id);
      if (!o) return { tipo: "NaoEncontrada" as const };
      if (c.situacao === "Concluída" || c.situacao === "Cancelada")
        return { tipo: "ObraEncerrada" as const };
      if (o.versao !== v.data.versao) return { tipo: "Conflito" as const };
      if (!proximaSituacao(o.situacao, v.data.situacao))
        return { tipo: "TransicaoInvalida" as const };
      await s.repo.mudar(o, v.data.situacao, u.id);
      return { tipo: "SituacaoAlterada" as const };
    });
  } catch {
    return { tipo: "FalhaAoGravar" as const };
  }
}

/** O savepoint desfaz somente o consumidor que falhou; a origem e a entrega pendente ficam gravadas. */
async function tentarEntrega(s: ServicosOcorrencia, e: EntregaOcorrencia) {
  if (e.entregue) return;
  try {
    await s.repo.tentar(async () => {
      if (e.destino === "Planejamento") await s.planejamento.receber(e.usuario, e.evento);
      else if (e.destino === "Pessoas") await s.pessoas.receber(e.usuario, e.evento);
      else {
        if (!s.financeiro) throw new Error("Consumidor financeiro indisponível");
        await s.financeiro.receber(
          e.usuario,
          e.evento as Parameters<NonNullable<ServicosOcorrencia["financeiro"]>["receber"]>[1],
        );
      }
      await s.repo.entregue(e.id);
    });
  } catch {
    await s.repo.adiar(e.id);
  }
}
async function entregarDaOcorrencia(s: ServicosOcorrencia, obra: string, id: string) {
  for (const e of await s.repo.entregas(obra))
    if (e.ocorrenciaId === id && !e.entregue) await tentarEntrega(s, e);
}
/** Porta de reprocessamento usa só dados persistidos, nunca um evento informado pelo cliente. */
export async function reenviarImpactos(
  s: ServicosOcorrencia,
  u: UsuarioAutenticado | undefined,
  obra: string,
  id: string,
) {
  if (!z.uuid().safeParse(id).success) return { tipo: "CamposInvalidos" as const };
  try {
    return await s.repo.transacionar(async () => {
      if (!(await autorizarOcorrencia(s, u, obra, "registrar")))
        return { tipo: "AcessoNegado" as const };
      if (!(await s.repo.listar(obra)).some((o) => o.id === id))
        return { tipo: "NaoEncontrada" as const };
      await entregarDaOcorrencia(s, obra, id);
      return {
        tipo: "RepassesConsultados" as const,
        pendentes: (await s.repo.entregas(obra)).filter((e) => e.ocorrenciaId === id && !e.entregue)
          .length,
      };
    });
  } catch {
    return { tipo: "FalhaAoReenviar" as const };
  }
}
/** Cada lote é curto e cada Obra é bloqueada antes de reler o estado das entregas. */
export async function reprocessarPendencias(s: ServicosOcorrencia) {
  for (const e of await s.repo.pendentes()) {
    await s.repo.transacionar(async () => {
      await s.obras.consultarContexto(e.obra, e.usuario, true);
      const atual = (await s.repo.entregas(e.obra)).find((a) => a.id === e.id);
      if (atual && !atual.entregue) await tentarEntrega(s, atual);
    });
  }
}
