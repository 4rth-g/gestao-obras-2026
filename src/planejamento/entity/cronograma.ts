import { dataISOValida } from "./calendario.ts";
import type { Atividade, Marco } from "./tipos.ts";
const DIA = 86400000;
function ordinal(data: string): number {
  if (!dataISOValida(data)) throw new Error("Data civil inválida no cronograma.");
  const d = new Date(0);
  d.setUTCFullYear(
    Number(data.slice(0, 4)),
    Number(data.slice(5, 7)) - 1,
    Number(data.slice(8, 10)),
  );
  return d.getTime() / DIA;
}
function civil(dia: number): string {
  return new Date(dia * DIA).toISOString().slice(0, 10);
}
export type EscalaCronograma = {
  inicio: string;
  termino: string;
  dias: number;
  marcas: readonly { data: string; posicao: number }[];
};
export function terminoRepresentado(a: Atividade, hoje: string): string | undefined {
  return a.terminoReal ?? (a.inicioReal ? (a.inicioReal > hoje ? a.inicioReal : hoje) : undefined);
}
/** Escala civil inclusiva. Não altera as regras de duração e defasagem em dias úteis. */
export function construirEscalaCronograma(
  atividades: readonly Atividade[],
  marcos: readonly Marco[],
  hoje: string,
  limites: { inicio?: string; termino?: string } = {},
): EscalaCronograma {
  ordinal(hoje);
  let minimo = Infinity,
    maximo = -Infinity;
  const incluir = (data: string | undefined) => {
    if (data && dataISOValida(data)) {
      const d = ordinal(data);
      minimo = Math.min(minimo, d);
      maximo = Math.max(maximo, d);
    }
  };
  for (const a of atividades) {
    incluir(a.inicioPlanejado);
    incluir(a.terminoPlanejado);
    incluir(a.inicioReal);
    incluir(terminoRepresentado(a, hoje));
  }
  for (const m of marcos) incluir(m.data);
  const inicio = limites.inicio
    ? ordinal(limites.inicio)
    : Number.isFinite(minimo)
      ? minimo
      : limites.termino
        ? ordinal(limites.termino)
        : ordinal(hoje);
  const termino = limites.termino
    ? ordinal(limites.termino)
    : Math.max(inicio, Number.isFinite(maximo) ? maximo : inicio);
  if (termino < inicio) throw new Error("Intervalo de visualização inválido.");
  const dias = termino - inicio + 1;
  const pontos = [
    ...new Set(
      Array.from(
        { length: Math.min(7, dias) },
        (_, i) => inicio + Math.round((i * (dias - 1)) / Math.max(1, Math.min(7, dias) - 1)),
      ),
    ),
  ];
  return {
    inicio: civil(inicio),
    termino: civil(termino),
    dias,
    marcas: pontos.map((d) => ({ data: civil(d), posicao: ((d - inicio + 0.5) / dias) * 100 })),
  };
}
export function posicionarIntervalo(escala: EscalaCronograma, inicio: string, termino: string) {
  if (!dataISOValida(inicio) || !dataISOValida(termino) || termino < inicio) return undefined;
  const ini = ordinal(inicio),
    fim = ordinal(termino),
    primeiro = ordinal(escala.inicio),
    ultimo = ordinal(escala.termino);
  if (fim < primeiro || ini > ultimo) return undefined;
  return {
    inicio: ((Math.max(ini, primeiro) - primeiro) / escala.dias) * 100,
    largura: ((Math.min(fim, ultimo) - Math.max(ini, primeiro) + 1) / escala.dias) * 100,
    cortadoInicio: ini < primeiro,
    cortadoFim: fim > ultimo,
  };
}
export function posicionarMarco(escala: EscalaCronograma, data: string) {
  if (!dataISOValida(data) || data < escala.inicio || data > escala.termino) return undefined;
  return ((ordinal(data) - ordinal(escala.inicio) + 0.5) / escala.dias) * 100;
}
/** Marcos da Obra/Etapa não têm responsável ou prioridade próprios; os ligados à Atividade seguem seus filtros. */
export function selecionarMarcosCronograma(
  marcos: readonly Marco[],
  atividades: readonly Atividade[],
  visiveis: readonly Atividade[],
  etapa: string,
  limites: { inicio?: string; termino?: string },
) {
  const ids = new Set(visiveis.map((a) => a.id));
  const porId = new Map(atividades.map((a) => [a.id, a]));
  return marcos.filter((m) => {
    if (
      (limites.inicio && m.data < limites.inicio) ||
      (limites.termino && m.data > limites.termino)
    )
      return false;
    if (m.atividadeId)
      return ids.has(m.atividadeId) && (!etapa || porId.get(m.atividadeId)?.etapaId === etapa);
    return !etapa || !m.etapaId || m.etapaId === etapa;
  });
}
