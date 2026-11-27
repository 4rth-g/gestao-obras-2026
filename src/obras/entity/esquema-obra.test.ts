import { describe, expect, it } from "@jest/globals";
import { esquemaObra } from "./esquema-obra.ts";

const valida = {
  nome: "Residencial Jardim Rosa",
  tipo: "residencial",
  cidade: "São Cristóvão",
  uf: "SE",
  inicioPrevisto: "2027-01-10",
  terminoPrevisto: "2027-12-20",
};

describe("esquemaObra", () => {
  it("aceita uma obra válida", () => {
    expect(esquemaObra.safeParse(valida).success).toBe(true);
  });

  it("rejeita término antes do início, apontando o campo", () => {
    const resultado = esquemaObra.safeParse({ ...valida, terminoPrevisto: "2026-01-01" });
    expect(resultado.success).toBe(false);
    expect(resultado.error?.issues[0]?.path).toEqual(["terminoPrevisto"]);
  });
});
