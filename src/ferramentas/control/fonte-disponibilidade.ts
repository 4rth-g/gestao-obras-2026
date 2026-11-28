import type {
  FonteDisponibilidade,
  ImpedimentoRecurso,
  PedidoDisponibilidade,
} from "../../planejamento/api.ts";
export const FONTE_DISPONIBILIDADE_MAQUINARIO = Symbol("FonteDisponibilidadeMaquinario");
export const REPOSITORIO_DISPONIBILIDADE_MAQUINARIO = Symbol(
  "RepositorioDisponibilidadeMaquinario",
);
export type AgendaDisponibilidadeMaquinario = {
  id: string;
  itemId: string;
  obraCodigo: string | null;
  atividadeId: string | null;
  tipo: string;
  inicio: string;
  fim: string;
  naturezaBloqueio: string | null;
  retiradaEm: string | null;
  devolvidaEm: string | null;
};
export interface RepositorioDisponibilidadeMaquinario {
  consultar(
    obra: string,
    atividades: readonly string[],
    sinal: AbortSignal,
  ): Promise<{
    itens: { id: string; nome: string; ativo: boolean }[];
    agenda: AgendaDisponibilidadeMaquinario[];
  }>;
}
const depois = (data: string) => {
  const d = new Date(`${data}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};
const antes = (data: string) => {
  const d = new Date(`${data}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
};
export function fonteDisponibilidadeMaquinario(
  repo: RepositorioDisponibilidadeMaquinario,
): FonteDisponibilidade {
  return {
    origem: "Ferramentas e Maquinário",
    async consultar(pedido: PedidoDisponibilidade, sinal: AbortSignal) {
      sinal.throwIfAborted();
      if (!pedido.atividades.length) return { tipo: "Consultada", impedimentos: [] };
      const dados = await repo.consultar(
        pedido.obra,
        pedido.atividades.map((a) => a.id),
        sinal,
      );
      sinal.throwIfAborted();
      const impedimentos: ImpedimentoRecurso[] = [];
      for (const a of pedido.atividades) {
        const proprias = dados.agenda.filter(
          (g) =>
            g.obraCodigo === pedido.obra &&
            g.atividadeId === a.id &&
            ["Reserva", "Alocação"].includes(g.tipo) &&
            !g.devolvidaEm,
        );
        for (const itemId of new Set(proprias.map((g) => g.itemId))) {
          const item = dados.itens.find((i) => i.id === itemId);
          if (!item) throw new Error("Item vinculado indisponível");
          const emitir = (
            chave: string,
            tipo: "Indisponibilidade" | "Conflito",
            descricao: string,
            inicio = a.inicioPlanejado,
            termino = a.terminoPlanejado,
          ) =>
            impedimentos.push({
              chaveOrigem: chave,
              atividadeId: a.id,
              recurso: { id: item.id, nome: item.nome },
              tipo,
              descricao,
              inicio,
              termino,
            });
          if (!item.ativo)
            emitir(
              `item:${item.id}:inativo`,
              "Indisponibilidade",
              "Item de maquinário está inativo.",
            );
          // A agenda própria pode deixar de cobrir o plano quando suas datas são reprogramadas.
          let proximo: string | null = a.inicioPlanejado;
          for (const g of proprias
            .filter((g) => g.itemId === item.id)
            .sort((x, y) => x.inicio.localeCompare(y.inicio) || x.fim.localeCompare(y.fim))) {
            if (proximo === null || g.fim < proximo || g.inicio > a.terminoPlanejado) continue;
            if (g.inicio > proximo)
              emitir(
                `item:${item.id}:cobertura:${proximo}`,
                "Indisponibilidade",
                "Agenda do item não cobre este trecho do período planejado.",
                proximo,
                antes(g.inicio),
              );
            proximo = g.fim >= a.terminoPlanejado ? null : depois(g.fim);
          }
          if (proximo !== null)
            emitir(
              `item:${item.id}:cobertura:${proximo}`,
              "Indisponibilidade",
              "Agenda do item não cobre este trecho do período planejado.",
              proximo,
            );
          for (const g of dados.agenda.filter(
            (g) => g.itemId === item.id && !proprias.some((p) => p.id === g.id),
          )) {
            const retido = g.tipo === "Alocação" && !!g.retiradaEm && !g.devolvidaEm;
            if (!retido && (g.inicio > a.terminoPlanejado || g.fim < a.inicioPlanejado)) continue;
            // Outros contextos são usados para detectar conflito, sem divulgar Obra/Atividade/operador.
            emitir(
              `agenda:${g.id}`,
              g.tipo === "Bloqueio" ? "Indisponibilidade" : "Conflito",
              g.tipo === "Bloqueio"
                ? g.naturezaBloqueio === "Manutenção"
                  ? "Item com manutenção no período planejado."
                  : "Item bloqueado no período planejado."
                : retido
                  ? "Item com retirada sem devolução em outra atividade."
                  : "Item reservado ou alocado em outra atividade no período planejado.",
              retido ? a.inicioPlanejado : [g.inicio, a.inicioPlanejado].sort().at(-1)!,
              retido ? a.terminoPlanejado : [g.fim, a.terminoPlanejado].sort()[0]!,
            );
          }
        }
      }
      return { tipo: "Consultada", impedimentos };
    },
  };
}
