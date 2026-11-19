import { describe, expect, it } from "@jest/globals";
import fc from "fast-check";
import { centavos, deReais, formatarReais, somar } from "./dinheiro.ts";

describe("dinheiro", () => {
  it("converte reais em centavos sem erro de ponto flutuante", () => {
    expect(deReais(0.1 + 0.2)).toBe(30);
  });

  it("a soma não depende da ordem (teste de propriedade)", () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: -1e9, max: 1e9 })), (lista) => {
        const valores = lista.map(centavos);
        expect(somar(...valores)).toBe(somar(...valores.toReversed()));
      }),
    );
  });

  it("formata em reais", () => {
    expect(formatarReais(centavos(123456))).toMatch(/1\.234,56/);
  });
});
