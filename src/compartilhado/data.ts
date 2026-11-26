/**
 * Data de hoje (AAAA-MM-DD) no fuso do servidor. toISOString() sozinho usaria UTC
 * e, das 21h à meia-noite (UTC−3), devolveria o dia seguinte.
 */
export function dataDeHoje(agora = new Date()): string {
  const local = new Date(agora.getTime() - agora.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}
