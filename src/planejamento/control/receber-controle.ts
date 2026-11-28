import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import { esquemaEventoControle, type ConfirmacaoEvento } from "../entity/esquema-integracao.ts";
import { atualizarProgresso } from "../entity/progresso.ts";
import { podeAtualizarProgresso } from "./manter-execucao.ts";
import { podeConsultarEtapas, obraEncerrada } from "./permissoes-etapas.ts";
import type { ServicosIntegracao } from "./contratos-integracao.ts";
/** Não captura falha de persistência: deve abortar também a transação do produtor. */
export async function receberControle(
  deps: ServicosIntegracao,
  u: UsuarioAutenticado | undefined,
  entrada: unknown,
) {
  if (!u?.id) return { tipo: "NaoAutenticado" as const };
  const v = esquemaEventoControle.safeParse(entrada);
  if (!v.success) return { tipo: "EventoInvalido" as const };
  const e = v.data;
  return deps.repositorio.transacionar(async (tx) => {
    const c = await deps.obras.consultarContexto(e.obra, u, true);
    if (!c || !podeConsultarEtapas(c)) return { tipo: "AcessoNegado" as const };
    const impressao = deps.imprimir(e, u.id);
    const anterior = await tx.recebido(e.tipo, e.chaveOrigem);
    if (anterior)
      return anterior.impressao === impressao
        ? { tipo: "Repetido" as const, resultado: anterior.resultado }
        : { tipo: "ChaveReutilizada" as const };
    if (obraEncerrada(c)) return { tipo: "ObraEncerrada" as const };
    const plano = await tx.plano(e.obra);
    const a = e.atividadeId ? plano.atividades.find((a) => a.id === e.atividadeId) : undefined;
    if (e.atividadeId && !a) return { tipo: "NaoEncontrada" as const };
    if (a?.cancelada) return { tipo: "AtividadeCancelada" as const };
    if (
      e.tipo !== "AndamentoRegistrado" &&
      e.etapaId &&
      !plano.etapas.some((t) => t.id === e.etapaId)
    )
      return { tipo: "NaoEncontrada" as const };
    let resultado: ConfirmacaoEvento;
    if (e.tipo === "AndamentoRegistrado") {
      if (!a) return { tipo: "NaoEncontrada" as const };
      if (!podeAtualizarProgresso(c, a)) return { tipo: "AcessoNegado" as const };
      if (a.versao !== e.progresso.versao) return { tipo: "Conflito" as const };
      const r = atualizarProgresso(
        a,
        { ...e.progresso, origem: "Controle Operacional da Obra", chaveOrigem: e.chaveOrigem },
        { autorId: u.id, instante: deps.agora() },
      );
      if (r.tipo !== "Atualizado") return { tipo: "ProgressoInvalido" as const };
      const atualizacao = {
        ...r.atualizacao,
        id: deps.gerarId(),
        versaoAtividade: e.progresso.versao + 1,
      };
      if (
        !(await tx.gravarProgresso(
          e.obra,
          a,
          { ...r.atividade, versao: atualizacao.versaoAtividade },
          atualizacao,
          deps.gerarId(),
        ))
      )
        return { tipo: "Conflito" as const };
      resultado = { tipo: "AndamentoRecebido", atualizacao };
    } else {
      const impedimento = {
        ...e,
        id: deps.gerarId(),
        origem: "Controle Operacional da Obra" as const,
        autorId: u.id,
        instante: deps.agora(),
      };
      await tx.gravarImpedimento(impedimento, deps.gerarId());
      resultado = { tipo: "ImpedimentoRecebido", impedimento };
    }
    await tx.guardar(e, impressao, resultado, deps.gerarId());
    return { tipo: "Recebido" as const, resultado };
  });
}
