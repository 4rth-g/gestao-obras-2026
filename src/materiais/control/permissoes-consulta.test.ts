import { expect, test } from "@jest/globals";
import { podeConsultarMateriaisNaObra, podeMovimentarNaObra } from "./movimentar-materiais.ts";
const contexto = (papeis: string[], gestor = false, ativo = true, administrador = false) => ({
  papeis,
  usuario: { ativo, gestor, administrador },
});
test.each(["Responsável técnico", "Responsável financeiro", "Gestor da obra"])(
  "Tabela 83: %s isolado não consulta estoque",
  (papel) => {
    expect(podeConsultarMateriaisNaObra(contexto([papel]))).toBe(false);
  },
);
test("Tabela 83: papéis somam permissão; Cliente apenas consulta; global Gestor exige vínculo", () => {
  expect(
    podeConsultarMateriaisNaObra(contexto(["Responsável técnico", "Integrante da equipe"])),
  ).toBe(true);
  expect(podeConsultarMateriaisNaObra(contexto(["Cliente"]))).toBe(true);
  expect(podeMovimentarNaObra(contexto(["Cliente"]))).toBe(false);
  expect(podeConsultarMateriaisNaObra(contexto([], true))).toBe(false);
  expect(podeConsultarMateriaisNaObra(contexto(["Gestor da obra"], true))).toBe(true);
  expect(podeConsultarMateriaisNaObra(contexto([], false, true, true))).toBe(true);
  expect(podeConsultarMateriaisNaObra(contexto(["Cliente"], false, false))).toBe(false);
});
