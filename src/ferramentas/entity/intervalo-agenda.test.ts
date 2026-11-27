import { describe, expect, it } from "@jest/globals";
import { intervaloValido, intervalosConflitam, type IntervaloAgenda } from "./intervalo-agenda.ts";

function periodo(inicio: string, fim: string): IntervaloAgenda {
  return { inicio: new Date(inicio), fim: new Date(fim) };
}

describe("Agenda FER — Validação de intervalos", () => {
  const base = periodo("2026-12-01T08:00:00Z", "2026-12-01T12:00:00Z");

  it("aceita intervalo válido", () => {
    expect(intervaloValido(base)).toBe(true);
  });

  it("rejeita intervalo invertido ou vazio", () => {
    expect(intervaloValido(periodo("2026-12-01T12:00:00Z", "2026-12-01T08:00:00Z"))).toBe(false);

    expect(intervaloValido(periodo("2026-12-01T08:00:00Z", "2026-12-01T08:00:00Z"))).toBe(false);
  });

  it("identifica sobreposição parcial", () => {
    expect(intervalosConflitam(base, periodo("2026-12-01T10:00:00Z", "2026-12-01T14:00:00Z"))).toBe(
      true,
    );
  });

  it("identifica intervalo totalmente contido", () => {
    expect(intervalosConflitam(base, periodo("2026-12-01T09:00:00Z", "2026-12-01T11:00:00Z"))).toBe(
      true,
    );
  });

  it("permite períodos consecutivos", () => {
    expect(intervalosConflitam(base, periodo("2026-12-01T12:00:00Z", "2026-12-01T16:00:00Z"))).toBe(
      false,
    );
  });

  it("rejeita datas inválidas", () => {
    expect(() => intervalosConflitam(base, periodo("invalido", "2026-12-01T16:00:00Z"))).toThrow(
      RangeError,
    );
  });
});
