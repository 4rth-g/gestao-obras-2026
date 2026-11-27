import { describe, expect, it } from "@jest/globals";
import { cnpjValido, cpfValido, formatarCep, formatarDocumento } from "./documento.ts";

describe("CPF e CNPJ (tabela de campos da ERS)", () => {
  it.each([
    ["529.982.247-25", true], // com máscara
    ["52998224725", true], // só dígitos
    ["529.982.247-24", false], // segundo dígito errado
    ["529.982.247-15", false], // primeiro dígito errado
    ["111.111.111-11", false], // todos iguais
    ["5299822472", false], // 10 dígitos
  ])("CPF %s válido: %s", (cpf, esperado) => {
    expect(cpfValido(cpf)).toBe(esperado);
  });

  it.each([
    ["11.222.333/0001-81", true],
    ["11222333000181", true],
    ["11.222.333/0001-80", false],
    ["00.000.000/0000-00", false],
    ["1122233300018", false],
  ])("CNPJ %s válido: %s", (cnpj, esperado) => {
    expect(cnpjValido(cnpj)).toBe(esperado);
  });

  it("exibe com máscara", () => {
    expect(formatarDocumento("52998224725")).toBe("529.982.247-25");
    expect(formatarDocumento("11222333000181")).toBe("11.222.333/0001-81");
    expect(formatarCep("49000000")).toBe("49000-000");
  });
});
