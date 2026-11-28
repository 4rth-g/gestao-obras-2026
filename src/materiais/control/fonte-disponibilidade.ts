import type {
  FonteDisponibilidade,
  ImpedimentoRecurso,
  PedidoDisponibilidade,
} from "../../planejamento/api.ts";
import { unidades4 } from "../../compartilhado/decimal-exato.ts";
export const FONTE_DISPONIBILIDADE_MATERIAIS = Symbol("FonteDisponibilidadeMateriais");
export const REPOSITORIO_DISPONIBILIDADE_MATERIAIS = Symbol("RepositorioDisponibilidadeMateriais");
export type ReservaDisponibilidadeMaterial = {
  id: string;
  atividadeId: string;
  depositoId: string;
  depositoNome: string;
  depositoAtivo: boolean;
  materialId: string;
  materialNome: string;
  materialAtivo: boolean;
  restante: string;
  validade: string;
  fisico: string;
  totalReservado: string;
};
export interface RepositorioDisponibilidadeMateriais {
  consultar(
    obra: string,
    atividades: readonly string[],
    sinal: AbortSignal,
  ): Promise<ReservaDisponibilidadeMaterial[]>;
}
function depois(data: string) {
  const d = new Date(`${data}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}
export function fonteDisponibilidadeMateriais(
  repo: RepositorioDisponibilidadeMateriais,
): FonteDisponibilidade {
  return {
    origem: "Materiais e Estoque",
    async consultar(pedido: PedidoDisponibilidade, sinal: AbortSignal) {
      sinal.throwIfAborted();
      if (!pedido.atividades.length) return { tipo: "Consultada", impedimentos: [] };
      const reservas = await repo.consultar(
        pedido.obra,
        pedido.atividades.map((a) => a.id),
        sinal,
      );
      sinal.throwIfAborted();
      const impedimentos: ImpedimentoRecurso[] = [];
      for (const r of reservas) {
        const a = pedido.atividades.find((a) => a.id === r.atividadeId);
        if (!a || unidades4(r.restante) === 0n) continue;
        const recurso = {
          id: `${r.materialId}:${r.depositoId}`,
          nome: `${r.materialNome} — ${r.depositoNome}`,
        };
        const emitir = (motivo: string, descricao: string, inicio = a.inicioPlanejado) =>
          impedimentos.push({
            chaveOrigem: `reserva:${r.id}:${motivo}`,
            atividadeId: a.id,
            recurso,
            tipo: "Indisponibilidade",
            descricao,
            inicio,
            termino: a.terminoPlanejado,
          });
        if (!r.materialAtivo || !r.depositoAtivo)
          emitir(
            "inativo",
            !r.materialAtivo
              ? "Material da reserva está inativo."
              : "Depósito da reserva está inativo.",
          );
        if (r.validade < a.terminoPlanejado)
          emitir(
            "validade",
            `Reserva de material válida somente até ${r.validade}.`,
            r.validade < a.inicioPlanejado ? a.inicioPlanejado : depois(r.validade),
          );
        if (unidades4(r.fisico) < unidades4(r.totalReservado))
          emitir(
            "saldo",
            "Saldo físico não cobre as reservas vigentes deste material no depósito.",
          );
      }
      return { tipo: "Consultada", impedimentos };
    },
  };
}
