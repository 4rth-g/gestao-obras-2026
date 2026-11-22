import type { DataISO } from "./tipos.ts";

const MILISSEGUNDOS_POR_DIA = 86_400_000;

/** Calendário único da instalação: segunda a sexta, sem feriados (P1, tabela 56). */
export function dataISOValida(data: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return false;
  const ano = Number(data.slice(0, 4));
  const mes = Number(data.slice(5, 7));
  const dia = Number(data.slice(8, 10));
  if (ano < 1 || mes < 1 || mes > 12 || dia < 1 || dia > 31) return false;
  const instante = new Date(0);
  instante.setUTCFullYear(ano, mes - 1, dia);
  return (
    instante.getUTCFullYear() === ano &&
    instante.getUTCMonth() === mes - 1 &&
    instante.getUTCDate() === dia
  );
}

export function instanteISOValido(instante: string): boolean {
  return (
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(instante) &&
    dataISOValida(instante.slice(0, 10)) &&
    Number.isFinite(Date.parse(instante))
  );
}

function numeroDoDia(data: DataISO): number {
  if (!dataISOValida(data)) throw new Error(`Data inválida: ${data}`);
  const instante = new Date(0);
  instante.setUTCFullYear(
    Number(data.slice(0, 4)),
    Number(data.slice(5, 7)) - 1,
    Number(data.slice(8, 10)),
  );
  return instante.getTime() / MILISSEGUNDOS_POR_DIA;
}

function diaDaSemana(dia: number): number {
  return (((dia + 4) % 7) + 7) % 7;
}

function diaNumericoUtil(dia: number): boolean {
  const semana = diaDaSemana(dia);
  return semana !== 0 && semana !== 6;
}

function dataDoDia(dia: number): DataISO {
  const data = new Date(dia * MILISSEGUNDOS_POR_DIA).toISOString().slice(0, 10);
  if (!dataISOValida(data)) throw new Error("Resultado fora do intervalo de datas AAAA-MM-DD.");
  return data;
}

export function ehDiaUtil(data: DataISO): boolean {
  return diaNumericoUtil(numeroDoDia(data));
}

/** Conta inclusive as duas pontas; um intervalo só de fim de semana tem duração zero. */
export function contarDiasUteis(inicio: DataISO, termino: DataISO): number {
  const primeiro = numeroDoDia(inicio);
  const ultimo = numeroDoDia(termino);
  if (ultimo < primeiro) throw new Error("O término deve ser igual ou posterior ao início.");
  const quantidade = ultimo - primeiro + 1;
  const semanas = Math.floor(quantidade / 7);
  let uteis = semanas * 5;
  for (let resto = 0; resto < quantidade % 7; resto++) {
    if (diaNumericoUtil(primeiro + resto)) uteis++;
  }
  return uteis;
}

/** Distância assinada; sexta → segunda = 1, segunda → sexta anterior = -1. */
export function diferencaDiasUteis(inicio: DataISO, termino: DataISO): number {
  const primeiro = numeroDoDia(inicio);
  const ultimo = numeroDoDia(termino);
  if (primeiro === ultimo) return 0;
  if (ultimo < primeiro) return -diferencaDiasUteis(termino, inicio);
  return contarDiasUteis(inicio, termino) - (diaNumericoUtil(primeiro) ? 1 : 0);
}

/** Zero preserva a data, inclusive quando ela é sábado ou domingo. */
export function somarDiasUteis(data: DataISO, quantidade: number): DataISO {
  if (!Number.isSafeInteger(quantidade)) {
    throw new Error("A defasagem deve ser um inteiro seguro.");
  }
  let dia = numeroDoDia(data);
  if (quantidade === 0) return data;
  const direcao = quantidade > 0 ? 1 : -1;
  let restantes = Math.abs(quantidade);
  // Primeiro alinha um ponto de partida em fim de semana a um dia útil.
  if (!diaNumericoUtil(dia)) {
    do {
      dia += direcao;
    } while (!diaNumericoUtil(dia));
    restantes--;
  }
  dia += Math.floor(restantes / 5) * 7 * direcao;
  restantes %= 5;
  while (restantes > 0) {
    dia += direcao;
    if (diaNumericoUtil(dia)) restantes--;
  }
  return dataDoDia(dia);
}
