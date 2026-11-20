import { identificarConflitosDatas, ordenarAtividades } from "./dependencias.ts";
import type { Atividade, Dependencia } from "./tipos.ts";
import type { CoerenciaDependencias } from "./esquema-dependencia.ts";
/** Leitura tolerante: uma defasagem fora do calendário não oculta os demais conflitos. */
export function avaliarCoerenciaDependencias(
  atividades: readonly Atividade[],
  dependencias: readonly Dependencia[],
): CoerenciaDependencias {
  const ordenacao = ordenarAtividades(
    atividades.map((a) => a.id),
    dependencias,
  );
  const ciclo = ordenacao.tipo === "Ciclo" ? [...ordenacao.atividadeIds] : [];
  try {
    return {
      conflitos: [...identificarConflitosDatas(atividades, dependencias)],
      foraCalendario: [],
      ciclo,
    };
  } catch {
    const conflitos: CoerenciaDependencias["conflitos"] = [];
    const foraCalendario: string[] = [];
    for (const d of dependencias) {
      try {
        conflitos.push(...identificarConflitosDatas(atividades, [d]));
      } catch {
        foraCalendario.push(d.id);
      }
    }
    return { conflitos, foraCalendario, ciclo };
  }
}
