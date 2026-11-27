/**
 * UC-FER-02/03/06 — Intervalos da agenda FER.
 * Convenção proposta: início inclusivo e fim exclusivo.
 */
export interface IntervaloAgenda {
  inicio: Date;
  fim: Date;
}

export function intervaloValido(intervalo: IntervaloAgenda): boolean {
  const inicio = intervalo.inicio.getTime();
  const fim = intervalo.fim.getTime();

  return Number.isFinite(inicio) && Number.isFinite(fim) && inicio < fim;
}

export function intervalosConflitam(primeiro: IntervaloAgenda, segundo: IntervaloAgenda): boolean {
  if (!intervaloValido(primeiro) || !intervaloValido(segundo)) {
    throw new RangeError("Intervalo de agenda inválido");
  }

  return (
    primeiro.inicio.getTime() < segundo.fim.getTime() &&
    segundo.inicio.getTime() < primeiro.fim.getTime()
  );
}
