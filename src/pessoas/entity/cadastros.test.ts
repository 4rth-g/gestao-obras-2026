import { describe, it, expect } from "@jest/globals";
import { cpfValido, esquemaPessoa, esquemaEquipe } from "./cadastros.ts";
const id = crypto.randomUUID();
const pessoa = {
  nome: "Maria Silva",
  cpf: "529.982.247-25",
  funcaoId: id,
  diariaCentavos: 12550,
  ativo: true,
  qualificacoes: [],
};
describe("Cadastro de Pessoas e Equipes", () => {
  it("normaliza CPF e preserva centavos", () => {
    expect(esquemaPessoa.parse(pessoa)).toMatchObject({
      cpf: "52998224725",
      diariaCentavos: 12550,
    });
  });
  it.each(["11111111111", "00000000000", "52998224724", "123", "abcdefghijk"])(
    "rejeita CPF %s",
    (cpf) => expect(cpfValido(cpf)).toBe(false),
  );
  it.each([-1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])(
    "rejeita valor em centavos %s",
    (diariaCentavos) =>
      expect(esquemaPessoa.safeParse({ ...pessoa, diariaCentavos }).success).toBe(false),
  );
  it("aceita diária zero e validade opcional", () =>
    expect(
      esquemaPessoa.safeParse({
        ...pessoa,
        diariaCentavos: 0,
        qualificacoes: [{ tipo: "NR-35", validade: null }],
      }).success,
    ).toBe(true));
  it("rejeita validade impossível e qualificações repetidas", () => {
    expect(
      esquemaPessoa.safeParse({
        ...pessoa,
        qualificacoes: [{ tipo: "NR-35", validade: "2027-02-29" }],
      }).success,
    ).toBe(false);
    expect(
      esquemaPessoa.safeParse({
        ...pessoa,
        qualificacoes: [
          { tipo: "Soldagem", validade: null },
          { tipo: "soldágem", validade: null },
        ],
      }).success,
    ).toBe(false);
  });
  it("exige líder membro e rejeita repetição de membros", () => {
    expect(
      esquemaEquipe.safeParse({ nome: "Equipe Alfa", liderId: id, membros: [id], ativo: true })
        .success,
    ).toBe(true);
    expect(
      esquemaEquipe.safeParse({
        nome: "Equipe Alfa",
        liderId: crypto.randomUUID(),
        membros: [id],
        ativo: true,
      }).success,
    ).toBe(false);
    expect(
      esquemaEquipe.safeParse({ nome: "Equipe Alfa", liderId: id, membros: [id, id], ativo: true })
        .success,
    ).toBe(false);
  });
});
