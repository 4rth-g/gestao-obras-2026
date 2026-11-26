import { describe, expect, it } from "@jest/globals";
import { CodigoObra } from "./codigo-obra.ts";

describe("CodigoObra (RF-OBR-02)", () => {
  it.each([
    [2027, 1, "OBR-2027-001"],
    [2027, 123, "OBR-2027-123"],
    [2027, 999, "OBR-2027-999"], // maior sequencial com três dígitos
    [2027, 1000, "OBR-2027-1000"], // "no mínimo três dígitos": não corta o quarto
    [2027, 12345, "OBR-2027-12345"],
  ])("gera o código de obra para ano %i e sequencial %i", (ano, sequencial, esperado) => {
    const codigo = CodigoObra.gerar(ano, sequencial);
    expect(codigo.texto()).toBe(esperado);
  });

  it.each([
    [202, 1],
    [20270, 1],
    [2026.5, 1],
    [2027, 0],
    [2027, -1],
    [2027, 1.5],
    [2027, Number.NaN],
  ])("lança erro para ano %p e sequencial %p", (ano, sequencial) => {
    expect(() => CodigoObra.gerar(ano, sequencial)).toThrow();
  });
});
