import { dataISOValida, diferencaDiasUteis, somarDiasUteis } from "./calendario.ts";
import type { Atividade, DataISO, Dependencia, TipoDependencia } from "./tipos.ts";

export type ResultadoOrdenacao =
  | { tipo: "Ordenadas"; atividadeIds: readonly string[] }
  | { tipo: "GrafoInvalido"; mensagem: string }
  | { tipo: "Ciclo"; atividadeIds: readonly string[] };

/** Kahn, O(V + E), sem recursão. O conjunto retornado no ciclo pode incluir sucessoras bloqueadas. */
export function ordenarAtividades(
  atividadeIds: readonly string[],
  dependencias: readonly Dependencia[],
): ResultadoOrdenacao {
  const entradas = new Map(atividadeIds.map((id) => [id, 0]));
  if (entradas.size !== atividadeIds.length) {
    return { tipo: "GrafoInvalido", mensagem: "Há identificadores de Atividade repetidos." };
  }
  const sucessoras = new Map<string, string[]>();
  for (const dependencia of dependencias) {
    if (!entradas.has(dependencia.predecessoraId) || !entradas.has(dependencia.sucessoraId)) {
      return { tipo: "GrafoInvalido", mensagem: "Dependência referencia Atividade fora do plano." };
    }
    entradas.set(dependencia.sucessoraId, (entradas.get(dependencia.sucessoraId) ?? 0) + 1);
    const lista = sucessoras.get(dependencia.predecessoraId) ?? [];
    lista.push(dependencia.sucessoraId);
    sucessoras.set(dependencia.predecessoraId, lista);
  }
  const prontas = atividadeIds.filter((id) => entradas.get(id) === 0);
  const ordem: string[] = [];
  for (const id of prontas) {
    ordem.push(id);
    for (const sucessora of sucessoras.get(id) ?? []) {
      const restantes = (entradas.get(sucessora) ?? 0) - 1;
      entradas.set(sucessora, restantes);
      if (restantes === 0) prontas.push(sucessora);
    }
  }
  if (ordem.length !== atividadeIds.length) {
    return {
      tipo: "Ciclo",
      atividadeIds: atividadeIds.filter((id) => (entradas.get(id) ?? 0) > 0),
    };
  }
  return { tipo: "Ordenadas", atividadeIds: ordem };
}

export type ConflitoDependencia = Readonly<{
  dependenciaId: string;
  predecessoraId: string;
  sucessoraId: string;
  campo: "inicioPlanejado" | "terminoPlanejado";
  dataInformada: DataISO;
  dataMinima: DataISO;
  diferencaDiasUteis: number;
}>;

type LimiteDependencia = {
  campo: ConflitoDependencia["campo"];
  referencia: DataISO;
  deslocamento: number;
};

function limiteDependencia(
  predecessora: Atividade,
  tipo: TipoDependencia,
  defasagem: number,
): LimiteDependencia {
  // Convenção provisória documentada em docs/planejamento.md: datas inclusivas.
  switch (tipo) {
    case "Término-Início":
      return {
        campo: "inicioPlanejado",
        referencia: predecessora.terminoPlanejado,
        deslocamento: defasagem + 1,
      };
    case "Início-Início":
      return {
        campo: "inicioPlanejado",
        referencia: predecessora.inicioPlanejado,
        deslocamento: defasagem,
      };
    case "Término-Término":
      return {
        campo: "terminoPlanejado",
        referencia: predecessora.terminoPlanejado,
        deslocamento: defasagem,
      };
    case "Início-Término":
      return {
        campo: "terminoPlanejado",
        referencia: predecessora.inicioPlanejado,
        deslocamento: defasagem,
      };
  }
}

/** Apenas informa conflitos: RF-PEX-15 reserva a alteração de datas ao gestor. */
export function identificarConflitosDatas(
  atividades: readonly Atividade[],
  dependencias: readonly Dependencia[],
): readonly ConflitoDependencia[] {
  const porId = new Map(atividades.map((atividade) => [atividade.id, atividade]));
  const conflitos: ConflitoDependencia[] = [];
  for (const dependencia of dependencias) {
    const predecessora = porId.get(dependencia.predecessoraId);
    const sucessora = porId.get(dependencia.sucessoraId);
    if (!predecessora || !sucessora) continue; // Referência inválida é apontada por validarPlano.
    if (predecessora.cancelada || sucessora.cancelada) continue;
    const limite = limiteDependencia(predecessora, dependencia.tipo, dependencia.defasagem);
    if (!dataISOValida(limite.referencia) || !dataISOValida(sucessora[limite.campo])) continue;
    const dataMinima = somarDiasUteis(limite.referencia, limite.deslocamento);
    if (sucessora[limite.campo] < dataMinima) {
      conflitos.push({
        dependenciaId: dependencia.id,
        predecessoraId: predecessora.id,
        sucessoraId: sucessora.id,
        campo: limite.campo,
        dataInformada: sucessora[limite.campo],
        dataMinima,
        diferencaDiasUteis: diferencaDiasUteis(sucessora[limite.campo], dataMinima),
      });
    }
  }
  return conflitos;
}
