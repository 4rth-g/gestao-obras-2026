import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
import {
  ORIGENS_RECURSOS,
  esquemaDisponibilidade,
  type OrigemRecursos,
} from "../entity/esquema-integracao.ts";
import { podeConsultarEtapas } from "./permissoes-etapas.ts";
import type {
  ServicosIntegracao,
  FonteDisponibilidade,
  PedidoDisponibilidade,
} from "./contratos-integracao.ts";
async function consultarFonte(
  origem: OrigemRecursos,
  fontes: readonly FonteDisponibilidade[],
  pedido: PedidoDisponibilidade,
  limiteMs: number,
) {
  const encontradas = fontes.filter((f) => f.origem === origem);
  const falha = (motivo: string) => ({ origem, situacao: "Indisponivel" as const, motivo });
  if (encontradas.length !== 1)
    return falha(
      encontradas.length
        ? "Mais de uma fonte configurada para este módulo."
        : "Módulo ainda não conectado.",
    );
  const abortar = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const resposta = await Promise.race([
      Promise.resolve().then(() =>
        encontradas[0]!.consultar(
          { obra: pedido.obra, atividades: pedido.atividades.map((a) => ({ ...a })) },
          abortar.signal,
        ),
      ),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          abortar.abort();
          reject(new Error("Limite de consulta excedido."));
        }, limiteMs);
      }),
    ]);
    const r = esquemaDisponibilidade.safeParse(resposta);
    if (!r.success) return falha("A fonte retornou dados inválidos.");
    const ids = new Set(pedido.atividades.map((a) => a.id));
    const chaves = new Set<string>();
    if (
      r.data.impedimentos.some((i) => {
        const chave = JSON.stringify([i.chaveOrigem, i.atividadeId, i.recurso.id]);
        const repetida = chaves.has(chave);
        chaves.add(chave);
        return !ids.has(i.atividadeId) || repetida;
      })
    )
      return falha("A fonte retornou vínculos ou chaves inconsistentes.");
    return { origem, situacao: "Disponivel" as const, impedimentos: r.data.impedimentos };
  } catch {
    return falha(
      abortar.signal.aborted
        ? "Limite de consulta excedido."
        : "Não foi possível consultar a fonte oficial.",
    );
  } finally {
    if (timer) clearTimeout(timer);
  }
}
export async function consultarImpedimentos(
  deps: ServicosIntegracao,
  u: UsuarioAutenticado | undefined,
  obra: string,
  fontes: readonly FonteDisponibilidade[],
  limiteMs = 2000,
) {
  if (!u?.id) return { tipo: "NaoAutenticado" as const };
  if (!Number.isFinite(limiteMs) || limiteMs <= 0) throw new Error("Limite de consulta inválido.");
  try {
    const leitura = await deps.repositorio.transacionar(async (tx) => {
      const c = await deps.obras.consultarContexto(obra, u, true);
      if (!c || !podeConsultarEtapas(c)) return undefined;
      // Sem fornecedores, só precisamos dos eventos persistidos; evita reler o plano inteiro.
      const plano = fontes.length > 0 ? await tx.plano(obra) : undefined;
      return {
        eventos: await tx.listarImpedimentos(obra),
        pedido: {
          obra,
          atividades:
            plano?.atividades
              .filter((a) => !a.cancelada)
              .map((a) => ({
                id: a.id,
                inicioPlanejado: a.inicioPlanejado,
                terminoPlanejado: a.terminoPlanejado,
              })) ?? [],
        },
      };
    });
    if (!leitura) return { tipo: "AcessoNegado" as const };
    // Sem bloqueios de banco enquanto espera os módulos fornecedores.
    const fontesConsultadas = await Promise.all(
      ORIGENS_RECURSOS.map((o) => consultarFonte(o, fontes, leitura.pedido, limiteMs)),
    );
    return {
      tipo: "ImpedimentosConsultados" as const,
      consultadoEm: deps.agora(),
      eventos: leitura.eventos,
      fontes: fontesConsultadas,
    };
  } catch {
    return { tipo: "FalhaAoConsultar" as const };
  }
}
