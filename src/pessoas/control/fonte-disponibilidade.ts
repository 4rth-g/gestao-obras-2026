import type {
  FonteDisponibilidade,
  PedidoDisponibilidade,
  ImpedimentoRecurso,
} from "./fontes-alocacao.ts";
import type { RepositorioAlocacoes } from "./alocar-pessoas.ts";
import { sobrepoe } from "../entity/alocacao.ts";
export const FONTE_DISPONIBILIDADE_PESSOAS = Symbol("FonteDisponibilidadePessoas");
export function fonteDisponibilidadePessoas(repo: RepositorioAlocacoes): FonteDisponibilidade {
  return {
    origem: "Pessoas e Equipes",
    async consultar(pedido: PedidoDisponibilidade, sinal: AbortSignal) {
      if (sinal.aborted) throw new Error("Consulta cancelada");
      return repo.transacionar(async () => {
        await repo.bloquearCatalogo();
        const c = await repo.catalogo();
        const agenda = await repo.agenda();
        const impedimentos: ImpedimentoRecurso[] = [];
        for (const a of pedido.atividades) {
          const alocacoes = agenda.filter((l) => l.obra === pedido.obra && l.atividadeId === a.id);
          const periodo = { inicio: a.inicioPlanejado, fim: a.terminoPlanejado };
          for (const id of new Set(alocacoes.map((l) => l.pessoaId))) {
            const p = c.pessoas.find((p) => p.id === id);
            if (!p) continue;
            const outras = agenda.filter(
              (l) => l.pessoaId === id && l.atividadeId !== a.id && sobrepoe(l, periodo),
            );
            const motivo = !p.ativo
              ? "Pessoa inativa."
              : outras.length
                ? "Pessoa alocada em outra atividade durante o período planejado."
                : undefined;
            if (motivo)
              impedimentos.push({
                chaveOrigem: `pessoa:${id}`,
                atividadeId: a.id,
                recurso: { id, nome: p.nome },
                tipo: outras.length ? "Conflito" : "Indisponibilidade",
                descricao: motivo,
                inicio: periodo.inicio,
                termino: periodo.fim,
              });
          }
        }
        if (sinal.aborted) throw new Error("Consulta cancelada");
        return { tipo: "Consultada", impedimentos };
      });
    },
  };
}
