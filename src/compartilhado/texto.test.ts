import { describe, expect, it } from "@jest/globals";
import { normalizarNome } from "./texto.ts";

describe("normalizarNome (RF-OBR-04)", () => {
  it("ignora acentos e cedilha", () => {
    expect(normalizarNome("Edifício São José")).toBe("edificio sao jose");
    expect(normalizarNome("Açaí")).toBe(normalizarNome("acai"));
  });

  it("ignora maiúsculas e minúsculas", () => {
    expect(normalizarNome("RESIDENCIAL Jardim")).toBe("residencial jardim");
  });

  it("ignora espaços nas pontas, repetidos, tab e quebra de linha", () => {
    expect(normalizarNome("  Torre \t  Norte\n")).toBe("torre norte");
  });

  it("nomes que só diferem em acento, maiúscula ou espaço ficam iguais", () => {
    const variacoes = ["Edifício São José", "edificio sao jose", "  EDIFÍCIO  SÃO JOSÉ "];
    expect(new Set(variacoes.map(normalizarNome)).size).toBe(1);
  });

  it("nomes realmente diferentes continuam diferentes", () => {
    expect(normalizarNome("Torre Norte")).not.toBe(normalizarNome("Torre Sul"));
  });
});
