/** Horário de Brasília. O fuso é fixo para não depender da configuração do servidor (CI e containers usam UTC). */
const FUSO_HORARIO = "America/Sao_Paulo";

/**
 * Data de hoje (AAAA-MM-DD) no horário de Brasília. toISOString() usaria UTC e,
 * das 21h à meia-noite, devolveria o dia seguinte.
 */
export function dataDeHoje(agora = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: FUSO_HORARIO }).format(agora);
}
